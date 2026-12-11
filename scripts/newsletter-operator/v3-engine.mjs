import { randomBytes, createHash } from "node:crypto";
import { performance } from "node:perf_hooks";
import { setTimeout as sleep } from "node:timers/promises";
import { validateMeta, validatePreview, validateAudit, requireFreshPreview, requirePrepared } from "./core.mjs";
import { assertCapacity, NEWSLETTER_CAPACITY_V3, resolveCapacityPolicy, validV3Date, V3_TIMING } from "../../lib/newsletter/capacity-policy.mjs";
import { digestPattern, dispatchPreflightStop, dispatchScope, isV31, receiptPattern, sameAudience } from "./v31-contract.mjs";
import { budgetBufferFor } from "./v31-quota.mjs";

const productionFrom = "La Agenda Motor · EventoMotor <agenda@news.eventomotor.com>";
const productionReply = "info@eventomotor.com";
const wallClock = { now: () => performance.now(), sleep };
const sha256 = (value) => createHash("sha256").update(value, "utf8").digest("hex");
const safeUuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const fail = (code) => { throw new Error(code); };
const sameProjection = (a, b) => a.nationalCount === b.nationalCount && a.madridCount === b.madridCount;
const sameSnapshot = (a, b) => a.campaignId === b.campaignId && a.deliveryCount === b.deliveryCount &&
  a.audienceFrozenAt === b.audienceFrozenAt && sameProjection(a, b);

function assertRuntime(env) {
  if (["CI", "VERCEL", "VERCEL_ENV"].some((key) => env[key] !== undefined) ||
      env.NODE_ENV === "production") fail("remote_runtime_blocked");
}

export function parseV3Invocation(raw) {
  const input = JSON.parse(raw);
  if (!input || typeof input !== "object" || Array.isArray(input) ||
      Object.keys(input).some((key) => !["action", "edition", "date", "approval", "meta", "before", "evidence"].includes(key)) ||
      !["prepare", "send", "dispatch"].includes(input.action) || !validV3Date(input.date) ||
      typeof input.approval !== "string" || input.approval.length > 220) fail("v3_invocation_input_invalid");
  resolveCapacityPolicy(input.edition, input.meta?.capacityPolicy);
  if (input.action === "dispatch") {
    if (!isV31(input.edition, input.meta?.workflowProtocol)) fail("workflow_protocol_mismatch");
    dispatchScope(input.meta, input.approval);
  }
  assertCapacity(NEWSLETTER_CAPACITY_V3, input.action === "send" ? input.before?.deliveryCount : input.before?.eligibleCount);
  return input;
}

export async function executeV3Campaign({ input, meta, repo, quota, provider, render, env,
  clock = wallClock, newToken = () => randomBytes(32).toString("base64url") }) {
  const deadline = clock.now() + V3_TIMING.softTimeoutMs;
  assertRuntime(env);
  validateMeta(meta, input.edition, input.date);
  const policy = resolveCapacityPolicy(meta.edition, meta.capacityPolicy);
  const v31 = isV31(meta.edition, meta.workflowProtocol);
  if (policy !== NEWSLETTER_CAPACITY_V3 || meta.subject.startsWith("[PRUEBA]") ||
      env.NEWSLETTER_MODE !== "live" || env.NEWSLETTER_MAIL_TRANSPORT !== "resend" ||
      env.NEWSLETTER_PUBLIC_LAUNCH_ENABLED !== "public-newsletter-live" ||
      env[`NEWSLETTER_EDITION_${meta.edition}_CAMPAIGN_ARMED`] !== meta.campaignArm) fail("v3_mutation_not_armed");
  const audit = async () => validateAudit(await repo.audit(), meta);
  const quotaReady = (q) => q?.status === "ready" &&
    Number.isSafeInteger(q.intervalMs) && q.intervalMs >= V3_TIMING.minimumSendIntervalMs &&
    Number.isSafeInteger(q.rateWindowMs) && q.rateWindowMs >= 1;
  const gmailReady = async () => {
    if (!v31) return true;
    const proof = await repo.gmailProof();
    return proof?.approved === true && receiptPattern.test(proof.messageId ?? "");
  };
  const freeze = async (preview) => {
    const frozen = validatePreview({ identity: meta.identity, summary: await repo.prepare(preview) }, meta);
    const after = await audit();
    requirePrepared(after);
    if (frozen.campaignId !== after.campaignId || frozen.campaignStatus !== "prepared" ||
        frozen.audienceFrozenAt !== after.audienceFrozenAt || frozen.preparedCount !== after.preparedCount ||
        frozen.eligibleCount !== after.deliveryCount || !sameProjection(frozen, after) ||
        preview.eligibleCount !== after.deliveryCount || !sameProjection(preview, after) ||
        v31 && (!sameAudience(preview, after) || !sameAudience(frozen, after))) fail("frozen_snapshot_mismatch");
    return after;
  };
  const dispatch = input.action === "dispatch";
  if (dispatch && !v31) fail("workflow_protocol_mismatch");
  if ((dispatch || input.action === "send") &&
      (typeof provider?.sendEmail !== "function" || typeof render !== "function")) fail("send_dependencies_unavailable");
  let before, q;
  if (dispatch || input.action === "prepare") {
    if (!dispatch && input.approval !== `PREPARE:${meta.campaignKey}:${meta.identity.contentManifestDigest}`) fail("prepare_authorization_missing");
    const scope = dispatch ? dispatchScope(meta, input.approval) : input.before;
    const preview = validatePreview({ identity: meta.identity, summary: await repo.preview() }, meta, { diagnostic: dispatch });
    if (dispatch && preview.campaignStatus === "not_created" && preview.eligibleCount === 0) {
      return dispatchPreflightStop("dispatch_authorization_or_audience_changed");
    }
    requireFreshPreview(preview);
    if (preview.eligibleCount !== scope?.eligibleCount || !sameProjection(preview, scope) ||
        v31 && (!digestPattern.test(preview.audienceDigest ?? "") || !sameAudience(preview, scope))) {
      if (dispatch) return dispatchPreflightStop("dispatch_authorization_or_audience_changed");
      fail("audience_changed_pre_prepare");
    }
    if (!await gmailReady()) {
      if (dispatch) return dispatchPreflightStop("gmail_review_missing");
      fail("gmail_review_missing");
    }
    assertCapacity(policy, preview.eligibleCount);
    q = await quota(preview.eligibleCount);
    if (!quotaReady(q)) {
      if (dispatch) return dispatchPreflightStop("resend_capacity_not_ready", q);
      fail("resend_capacity_not_ready");
    }
    const quotaVerifiedAt = clock.now();
    before = await freeze(preview);
    if (!dispatch) return { invokedOnce: true };
    // Neither refresh quotas nor resume a partial dispatch after prepare. A
    // stale preflight is an audited stop; internal quota is also reserved in startSend.
    const observedAt = Date.parse(input.evidence?.observedAt);
    if (!(clock.now() - quotaVerifiedAt <= 60_000) ||
        q.source === "operator_dashboard_attestation" &&
          !(Date.now() - observedAt >= 0 && Date.now() - observedAt <= 5 * 60_000)) fail("dispatch_quota_expired_after_prepare_no_retry");
  } else if (input.action === "send") {
    before = await audit();
    requirePrepared(before);
    if (!sameSnapshot(before, input.before ?? {}) ||
        v31 && (!digestPattern.test(before.audienceDigest ?? "") || !sameAudience(before, input.before ?? {})) ||
        input.approval !== `SEND:${meta.campaignKey}:${before.campaignId}:${before.deliveryCount}`) fail("send_authorization_missing_or_snapshot_changed");
    if (!await gmailReady()) fail("gmail_review_missing");
    assertCapacity(policy, before.deliveryCount);
    q = await quota(before.deliveryCount);
    if (!quotaReady(q)) fail("resend_capacity_not_ready");
  } else fail("unknown_action");
  const checkClock = (reserveMs) => {
    if (!Number.isFinite(clock.now()) || clock.now() + reserveMs > deadline) fail("send_budget_exhausted_no_retry");
  };
  checkClock(V3_TIMING.deliveryReserveMs + V3_TIMING.finalAuditReserveMs);
  const started = validateAudit(await repo.startSend(before, v31 ? budgetBufferFor(q) : null), meta);
  if (started.campaignStatus !== "sending" || !sameSnapshot(started, before) ||
      v31 && !sameAudience(started, before) ||
      started.preparedCount !== before.deliveryCount || started.sendingCount ||
      started.acceptedCount || started.failedCount || started.unknownCount) fail("send_start_snapshot_mismatch");

  const deliveryIds = new Set(), addresses = new Set(), tokenHashes = new Set();
  const variantCounts = { national: 0, madrid: 0 };
  // Keep the account preflight GET and the first POST in separate rate windows.
  let nextCallAt = clock.now() + q.rateWindowMs;
  for (let count = 0; count < before.deliveryCount; count++) {
    const wait = Math.max(0, nextCallAt - clock.now());
    checkClock(wait + V3_TIMING.deliveryReserveMs + V3_TIMING.finalAuditReserveMs);
    if (wait) await clock.sleep(wait);
    checkClock(V3_TIMING.deliveryReserveMs + V3_TIMING.finalAuditReserveMs);

    const token = newToken();
    if (!/^[\w-]{43}$/.test(token)) fail("invalid_unsubscribe_token");
    const tokenHash = sha256(token);
    if (tokenHashes.has(tokenHash)) fail("duplicate_unsubscribe_token");
    tokenHashes.add(tokenHash);
    const claim = await repo.claim(before.campaignId, tokenHash);
    if (!claim || claim.campaignId !== before.campaignId || claim.attemptCount !== 1 ||
        ![claim.deliveryId, claim.claimId, claim.subscriberId].every((id) => safeUuid.test(id ?? "")) ||
        claim.idempotencyKey !== `newsletter/${before.campaignId}/${claim.deliveryId}/1` ||
        !Object.hasOwn(variantCounts, claim.contentVariant) ||
        typeof claim.recipientEmail !== "string" || claim.recipientEmail.length > 254 ||
        claim.recipientEmail !== claim.recipientEmail.toLowerCase() ||
        !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(claim.recipientEmail) ||
        deliveryIds.has(claim.deliveryId) || addresses.has(claim.recipientEmail)) fail("claim_identity_or_eligibility_invalid");
    deliveryIds.add(claim.deliveryId);
    addresses.add(claim.recipientEmail);
    const timestamp = new Date().toISOString();
    const markUnknown = async (reason) => {
      await repo.unknown(claim, timestamp, reason);
      fail(reason);
    };
    const unsubscribe = `https://www.eventomotor.com/newsletter/unsubscribe?token=${token}`;
    const message = render(claim.contentVariant, unsubscribe);
    if (!message?.html?.includes(unsubscribe) || !message?.text?.includes(unsubscribe)) fail("personalized_render_invalid");
    checkClock(V3_TIMING.providerTimeoutMs + V3_TIMING.rpcTimeoutMs + V3_TIMING.finalAuditReserveMs);
    nextCallAt = clock.now() + q.intervalMs;
    let response;
    try {
      response = await provider.sendEmail({
        from: productionFrom, replyTo: productionReply, to: [claim.recipientEmail],
        subject: meta.subject, html: message.html, text: message.text, idempotencyKey: claim.idempotencyKey,
      });
    } catch { await markUnknown("provider_connection_unknown_no_retry"); }
    if (response?.status === "accepted" && /^[A-Za-z0-9_:.\-]{1,200}$/.test(response.providerMessageId ?? "")) {
      try { await repo.accepted(claim, timestamp, response.providerMessageId); }
      catch { await markUnknown("accepted_persistence_unknown_no_retry"); }
    } else if (response?.status === "provider_error" && Number.isInteger(response.httpStatus) &&
      response.httpStatus >= 400 && response.httpStatus < 500 && ![408, 409].includes(response.httpStatus)) {
      await repo.failed(claim, timestamp, `provider_http_${response.httpStatus}`);
      fail("provider_rejected_no_retry");
    } else { await markUnknown("provider_result_unknown_no_retry"); }
    variantCounts[claim.contentVariant]++;
  }
  const after = await audit();
  if (!sameSnapshot(before, after) || v31 && !sameAudience(before, after) || variantCounts.national !== before.nationalCount ||
      variantCounts.madrid !== before.madridCount || after.campaignStatus !== "completed" ||
      after.acceptedCount !== after.deliveryCount || after.preparedCount || after.sendingCount ||
      after.failedCount || after.unknownCount) fail("send_reconciliation_failed_no_retry");
  return dispatch ? { invokedOnce: true, preparedOnce: true, sentOnce: true,
    campaignId: before.campaignId, audienceFrozenAt: before.audienceFrozenAt, quota: q } : { invokedOnce: true };
}
