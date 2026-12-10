import { assertRpcCapacity, capacityDiagnostic, LEGACY_CAPACITY, resolveCapacityPolicy, validV3Date } from "../../lib/newsletter/capacity-policy.mjs";
import { approvedGmailMessage, digestPattern, dispatchAuthorization, dispatchPreflightStop, dispatchScope, isDispatchPreflightStop, isV31, receiptPattern, sameAudience } from "./v31-contract.mjs";
import { budgetBufferFor } from "./v31-quota.mjs";

export class GateError extends Error {
  constructor(code, audit = null) { super(code); this.name = "GateError"; this.code = code; this.audit = audit; }
}

const fail = (code, audit) => { throw new GateError(code, audit); };
const integer = (value) => Number.isSafeInteger(value) && value >= 0;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const hash = /^[0-9a-f]{64}$/;

const policyOf = (meta) => {
  try { return resolveCapacityPolicy(meta.edition, meta.capacityPolicy); }
  catch { fail("capacity_policy_missing_or_mismatch"); }
};
const checkRpc = (meta, data) => {
  try { assertRpcCapacity(policyOf(meta), data); }
  catch { fail("rpc_capacity_policy_mismatch"); }
};

export function validateMeta(meta, edition, date) {
  if (policyOf(meta) !== LEGACY_CAPACITY && !validV3Date(date)) fail("v3_edition_date_invalid");
  if (meta.edition !== edition || meta.date !== date || meta.campaignKey !== `agenda_motor_${date.replaceAll("-", "_")}`) fail("edition_identity_mismatch");
  if (!meta.subject || !meta.assets?.length || !meta.urls?.length) fail("metadata_incomplete");
  for (const key of ["htmlSha256", "textSha256", "contentManifestDigest"]) if (!hash.test(meta.identity?.[key] || "")) fail("canonical_hash_missing");
  if (meta.identity.editionKey !== meta.campaignKey || meta.identity.subject !== meta.subject) fail("canonical_identity_mismatch");
  if (meta.testRecipient !== "rubensanchezrobotica@gmail.com" || !meta.testConfirm || !meta.testArm || !meta.campaignConfirm || !meta.campaignArm) fail("edition_protection_missing");
  for (const asset of meta.assets) if (!hash.test(asset.sha256) || !asset.file || !integer(asset.bytes)) fail("asset_manifest_invalid");
  return meta;
}

export function validatePreview(row, meta, { diagnostic = false } = {}) {
  if (!row || row.identity?.editionKey !== meta.campaignKey || row.identity?.subject !== meta.subject ||
      row.identity?.htmlSha256 !== meta.identity.htmlSha256 ||
      row.identity?.textSha256 !== meta.identity.textSha256 ||
      row.identity?.contentManifestDigest !== meta.identity.contentManifestDigest) fail("preview_identity_mismatch");
  const s = row.summary;
  if (!s) fail("preview_missing");
  checkRpc(meta, s);
  for (const key of ["eligibleCount", "nationalCount", "madridCount", "excludedCount", "duplicateCount", "invalidCount", "preparedCount", "sendingCount", "acceptedCount", "failedCount", "unknownCount", "retryableCount"]) {
    if (!integer(s[key])) fail("preview_counter_invalid");
  }
  if (s.nationalCount + s.madridCount !== s.eligibleCount ||
      (!diagnostic && s.eligibleCount > policyOf(meta).maxRecipients) || s.duplicateCount || s.invalidCount) fail("preview_audience_gate");
  return s;
}

export function requireFreshPreview(s) {
  if (s.campaignStatus !== "not_created" || s.campaignId !== null || s.audienceFrozenAt !== null ||
      s.eligibleCount < 1 || s.preparedCount || s.sendingCount || s.acceptedCount ||
      s.failedCount || s.unknownCount || s.retryableCount) fail("campaign_not_fresh");
}

export function validateAudit(a, meta, { diagnostic = false } = {}) {
  if (!a || !uuid.test(a.campaignId || "") || !a.audienceFrozenAt) fail("snapshot_missing");
  checkRpc(meta, a);
  for (const key of ["deliveryCount", "preparedCount", "sendingCount", "acceptedCount", "failedCount", "unknownCount", "nationalCount", "madridCount", "duplicateSubscriberCount", "duplicateEmailCount", "invalidVariantCount"]) {
    if (!integer(a[key])) fail("snapshot_counter_invalid");
  }
  if (a.deliveryCount < 1 || (!diagnostic && a.deliveryCount > policyOf(meta).maxRecipients) ||
      a.nationalCount + a.madridCount !== a.deliveryCount ||
      a.preparedCount + a.sendingCount + a.acceptedCount + a.failedCount + a.unknownCount !== a.deliveryCount ||
      a.duplicateSubscriberCount || a.duplicateEmailCount || a.invalidVariantCount) fail("snapshot_inconsistent");
  return a;
}

export function requirePrepared(a) {
  if (a.campaignStatus !== "prepared" || a.preparedCount !== a.deliveryCount ||
      a.sendingCount || a.acceptedCount || a.failedCount || a.unknownCount) fail("campaign_not_prepared");
}

async function quotaDiagnostic(adapter, meta, count) {
  if (typeof adapter.quota !== "function") return { status: "blocked", reason: "quota_adapter_unavailable" };
  if (count < 1) return { status: "blocked", reason: "audience_empty" };
  return adapter.quota(meta, count);
}

async function requireQuota(adapter, meta, count) {
  const quota = await quotaDiagnostic(adapter, meta, count);
  if (quota?.status !== "ready") fail(quota?.reason || "quota_unverifiable");
  return quota;
}

function aggregateAudit(a) {
  if (!a) return null;
  const keys = [
    "campaignId", "campaignStatus", "audienceFrozenAt", "deliveryCount",
    "preparedCount", "sendingCount", "acceptedCount", "failedCount", "unknownCount",
    "nationalCount", "madridCount", "duplicateSubscriberCount",
    "duplicateEmailCount", "invalidVariantCount",
  ];
  return Object.fromEntries(keys.map((key) => [key, a[key]]));
}

async function auditAfterUncertainty(adapter, meta) {
  try { return aggregateAudit(validateAudit(await adapter.audit(), meta)); }
  catch { return null; }
}

async function verifyPublication(adapter, meta, parallel) {
  if (!parallel) {
    await adapter.verifyAssets(meta);
    await adapter.verifyLinks(meta);
    return;
  }
  // Two independent streams, not N simultaneous requests. Wait for both to
  // consume/cancel all responses before continuing or reporting an error.
  const checks = await Promise.allSettled([adapter.verifyAssets(meta), adapter.verifyLinks(meta)]);
  const failed = checks.find((check) => check.status === "rejected");
  if (failed) throw failed.reason;
}

export async function operate(action, adapter, { edition, date, approval } = {}) {
  const meta = validateMeta(await adapter.meta(), edition, date);
  const policy = policyOf(meta);
  const v3 = policy !== LEGACY_CAPACITY;
  const v31 = isV31(edition, meta.workflowProtocol);
  const diagnostic = { diagnostic: v3 };
  const result = { action, edition, campaignKey: meta.campaignKey };
  if (action === "status") {
    const row = await adapter.preview();
    result.preview = validatePreview(row, meta, diagnostic);
    if (v3) {
      result.capacity = capacityDiagnostic(policy, result.preview.eligibleCount);
      result.quota = { status: "not_checked", reason: "run_preview_to_check_quota" };
      result.readyToPrepare = false;
    }
    return result;
  }
  if (action === "preview" || action === "approve-gmail") {
    if (action === "approve-gmail" && !v31) fail("workflow_protocol_mismatch");
    await verifyPublication(adapter, meta, v31);
    const row = await adapter.preview();
    result.preview = validatePreview(row, meta, diagnostic);
    if (action === "approve-gmail") {
      requireFreshPreview(result.preview);
      if (!digestPattern.test(result.preview.audienceDigest ?? "")) fail("dispatch_audience_digest_missing");
      let messageId;
      try { messageId = approvedGmailMessage(meta, approval); }
      catch { fail("gmail_review_authorization_missing"); }
      const proof = await adapter.approveGmail(meta, messageId);
      if (proof?.approved !== true || proof.messageId !== messageId) fail("gmail_review_not_persisted");
      result.gmail = proof;
    }
    result.readyToPrepare = (() => { try { requireFreshPreview(result.preview); return true; } catch { return false; } })();
    if (v3) {
      result.capacity = capacityDiagnostic(policy, result.preview.eligibleCount);
      result.quota = result.capacity.excess ? { status: "not_checked", reason: "audience_over_capacity" }
        : await quotaDiagnostic(adapter, meta, result.preview.eligibleCount);
      result.readyToPrepare &&= !result.capacity.excess && result.quota.status === "ready";
    }
    if (v31) {
      result.subject = meta.subject;
      const proof = result.gmail ?? (result.readyToPrepare ? await adapter.gmailProof(meta) : null);
      result.gmailApproved = proof?.approved === true && receiptPattern.test(proof.messageId ?? "");
      result.readyToDispatch = result.readyToPrepare && result.gmailApproved &&
        digestPattern.test(result.preview.audienceDigest ?? "") && typeof adapter.dispatch === "function";
      if (result.readyToDispatch) result.dispatchAuthorization = dispatchAuthorization(meta, result.preview);
    }
    return result;
  }
  if (action === "audit") {
    result.audit = validateAudit(await adapter.audit(), meta, diagnostic);
    if (v3) result.capacity = capacityDiagnostic(policy, result.audit.deliveryCount);
    return result;
  }
  if (action === "report") {
    const row = await adapter.preview();
    result.preview = validatePreview(row, meta, diagnostic);
    if (result.preview.campaignId) result.audit = validateAudit(await adapter.audit(), meta, diagnostic);
    if (v3) result.capacity = capacityDiagnostic(policy, result.audit?.deliveryCount ?? result.preview.eligibleCount);
    return result;
  }
  if (action === "test") {
    const expected = v31 ? `TEST:${meta.campaignKey}:${meta.identity.contentManifestDigest}` : `TEST:${meta.campaignKey}`;
    if (approval !== expected) fail("test_authorization_missing");
    requireFreshPreview(validatePreview(await adapter.preview(), meta));
    await verifyPublication(adapter, meta, v31);
    if (v31) await adapter.reserveTest(meta, budgetBufferFor(await requireQuota(adapter, meta, 1)));
    result.test = await adapter.test(meta);
    if (result.test?.status !== "accepted" || !result.test?.messageId) fail("test_provider_uncertain_no_retry");
    if (v31) {
      if (!receiptPattern.test(result.test.messageId)) fail("test_provider_uncertain_no_retry");
      await adapter.recordTest(meta, result.test.messageId);
      result.gmailApproval = `GMAIL:${meta.campaignKey}:${meta.identity.contentManifestDigest}:${result.test.messageId}`;
    }
    return result;
  }
  if (action === "dispatch") {
    if (!v31 || typeof adapter.dispatch !== "function") fail("dispatch_runner_not_available");
    let authorized;
    try { authorized = dispatchScope(meta, approval); }
    catch { return { ...result, dispatch: dispatchPreflightStop("dispatch_authorization_or_audience_changed") }; }
    try { await verifyPublication(adapter, meta, true); }
    catch { return { ...result, dispatch: dispatchPreflightStop("dispatch_publication_not_verified") }; }
    try { result.dispatch = await adapter.dispatch(meta, authorized); }
    catch { fail("dispatch_uncertain_no_retry", await auditAfterUncertainty(adapter, meta)); }
    if (isDispatchPreflightStop(result.dispatch)) return result;
    const a = validateAudit(await adapter.audit(), meta);
    if (result.dispatch?.preparedOnce !== true || result.dispatch?.sentOnce !== true ||
        result.dispatch.campaignId !== a.campaignId || a.deliveryCount !== authorized.eligibleCount ||
        !sameAudience(a, authorized) || a.campaignStatus !== "completed" || a.acceptedCount !== a.deliveryCount ||
        a.preparedCount || a.sendingCount || a.failedCount || a.unknownCount ||
        result.dispatch.audienceFrozenAt !== a.audienceFrozenAt) {
      fail("dispatch_not_fully_reconciled_no_retry", aggregateAudit(a));
    }
    result.audit = a;
    return result;
  }
  if (action === "prepare") {
    if (approval !== `PREPARE:${meta.campaignKey}:${meta.identity.contentManifestDigest}`) fail("prepare_authorization_missing");
    await adapter.verifyAssets(meta);
    await adapter.verifyLinks(meta);
    const row = await adapter.preview();
    const before = validatePreview(row, meta);
    requireFreshPreview(before);
    result.before = before;
    if (v3) result.quota = await requireQuota(adapter, meta, before.eligibleCount);
    try { result.prepare = await adapter.prepare(meta, before); }
    catch { fail("prepare_uncertain_no_retry", await auditAfterUncertainty(adapter, meta)); }
    const a = validateAudit(await adapter.audit(), meta);
    requirePrepared(a);
    if (a.deliveryCount !== before.eligibleCount || a.nationalCount !== before.nationalCount ||
        a.madridCount !== before.madridCount) fail("frozen_audience_mismatch");
    result.audit = a;
    return result;
  }
  if (action === "send") {
    const before = validateAudit(await adapter.audit(), meta);
    requirePrepared(before);
    if (approval !== `SEND:${meta.campaignKey}:${before.campaignId}:${before.deliveryCount}`) fail("send_authorization_missing");
    result.before = before;
    if (v3) {
      await adapter.verifyAssets(meta);
      await adapter.verifyLinks(meta);
      result.quota = await requireQuota(adapter, meta, before.deliveryCount);
    }
    try { result.send = await adapter.send(meta, before); }
    catch { fail("send_uncertain_no_retry", await auditAfterUncertainty(adapter, meta)); }
    result.audit = validateAudit(await adapter.audit(), meta);
    if (result.audit.campaignId !== before.campaignId || result.audit.deliveryCount !== before.deliveryCount ||
        (v3 && (result.audit.nationalCount !== before.nationalCount || result.audit.madridCount !== before.madridCount ||
          result.audit.audienceFrozenAt !== before.audienceFrozenAt))) fail("post_send_snapshot_mismatch", aggregateAudit(result.audit));
    if (result.audit.campaignStatus !== "completed" ||
        result.audit.acceptedCount !== result.audit.deliveryCount ||
        result.audit.preparedCount || result.audit.sendingCount ||
        result.audit.failedCount || result.audit.unknownCount) fail("send_not_fully_reconciled_no_retry", aggregateAudit(result.audit));
    return result;
  }
  fail("unknown_action");
}
