import { basename, dirname, join, resolve } from "node:path";
import { lstatSync, readFileSync } from "node:fs";

export const V31 = "newsletter-v3.1";
export const V31_FIRST = 20;
export const digestPattern = /^[a-f0-9]{64}$/;
export const receiptPattern = /^[A-Za-z0-9_.-]{1,120}$/;
export const internalMonthlyMax = 12_000;
export const DISPATCH_PREFLIGHT_REASONS = Object.freeze([
  "dispatch_authorization_or_audience_changed", "gmail_review_missing", "resend_capacity_not_ready",
  "dispatch_publication_not_verified",
]);

export function isV31(edition, protocol) {
  if (protocol == null) return false; // Historical editions keep their original contract.
  if (protocol !== V31 || !Number.isInteger(edition) || edition < V31_FIRST) throw new Error("workflow_protocol_mismatch");
  return true;
}

export function editionRootMatches(root, edition) {
  const suffix = String(edition).padStart(2, "0");
  return basename(root) === `eventomotor-newsletter-edition-${suffix}` ||
    (basename(root) === "eventomotor" && basename(dirname(root)) === `newsletter-edition-${suffix}`);
}

export function dispatchAuthorization(meta, before) {
  if (!isV31(meta.edition, meta.workflowProtocol) || !digestPattern.test(before.audienceDigest ?? "")) {
    throw new Error("dispatch_audience_digest_missing");
  }
  return ["DISPATCH", meta.campaignKey, meta.identity.contentManifestDigest,
    before.eligibleCount, before.nationalCount, before.madridCount, meta.capacityPolicy.version,
    before.audienceDigest].join(":");
}

export function dispatchScope(meta, approval) {
  const fields = typeof approval === "string" ? approval.split(":") : [];
  if (fields.length !== 8 || fields[0] !== "DISPATCH" ||
      fields.slice(3, 6).some((n) => !/^(?:0|[1-9][0-9]{0,3})$/.test(n))) {
    throw new Error("dispatch_authorization_or_audience_changed");
  }
  const [eligibleCount, nationalCount, madridCount] = fields.slice(3, 6).map(Number);
  const scope = { eligibleCount, nationalCount, madridCount, audienceDigest: fields[7] };
  if (!eligibleCount || eligibleCount > meta.capacityPolicy.maxRecipients ||
      nationalCount + madridCount !== eligibleCount || approval !== dispatchAuthorization(meta, scope)) {
    throw new Error("dispatch_authorization_or_audience_changed");
  }
  return scope;
}

export function dispatchPreflightStop(reason, quota) {
  if (!DISPATCH_PREFLIGHT_REASONS.includes(reason)) throw new Error("dispatch_stop_reason_invalid");
  return { status: "blocked_before_prepare", reason, invokedOnce: false, preparedOnce: false, sentOnce: false,
    ...(quota ? { quota } : {}) };
}

export function isDispatchPreflightStop(result) {
  return result?.status === "blocked_before_prepare" && DISPATCH_PREFLIGHT_REASONS.includes(result.reason) &&
    result.invokedOnce === false && result.preparedOnce === false && result.sentOnce === false;
}

export function assertDispatchLock(campaignKey, env) {
  const witness = env.NEWSLETTER_V31_DISPATCH_LOCK;
  if (process.platform !== "win32" || !env.USERPROFILE ||
      !/^agenda_motor_20[0-9]{2}_[0-9]{2}_[0-9]{2}$/.test(campaignKey) ||
      typeof witness !== "string" || !/^[a-f0-9]{32}$/.test(witness)) throw new Error("dispatch_launcher_lock_required");
  const path = resolve(join(env.USERPROFILE, "AppData", "Local", "EventoMotor", "NewsletterOperator", campaignKey + ".lock"));
  const stat = lstatSync(path);
  if (!stat.isFile() || stat.size !== 32 || readFileSync(path, "utf8") !== witness) {
    throw new Error("dispatch_launcher_lock_mismatch");
  }
}

export function approvedGmailMessage(meta, approval) {
  const prefix = `GMAIL:${meta.campaignKey}:${meta.identity.contentManifestDigest}:`;
  if (typeof approval !== "string" || !approval.startsWith(prefix) ||
      !receiptPattern.test(approval.slice(prefix.length))) throw new Error("gmail_review_authorization_missing");
  return approval.slice(prefix.length);
}

export function sameAudience(a, b) {
  return a.nationalCount === b.nationalCount && a.madridCount === b.madridCount &&
    a.audienceDigest === b.audienceDigest;
}

export function quotaPolicyFromEnvironment(env) {
  if (!env.NEWSLETTER_V31_POLICY) return undefined;
  const p = JSON.parse(env.NEWSLETTER_V31_POLICY);
  if (p?.schema !== "resend-v31-pro-guard-v1" || p.overageDisabled !== true ||
      p.providerMonthlyIncluded !== 50_000 || p.internalMonthlyMax !== internalMonthlyMax ||
      p.sendsPerSecondMax !== 2 || !Number.isSafeInteger(p.teamRatePerSecond) || p.teamRatePerSecond < 2 ||
      !Number.isSafeInteger(p.legacyTestAllowance) || p.legacyTestAllowance < 0 ||
      p.legacyTestAllowance >= internalMonthlyMax || !Number.isFinite(Date.parse(p.approvedAt))) {
    throw new Error("internal_budget_policy_invalid");
  }
  return p;
}
