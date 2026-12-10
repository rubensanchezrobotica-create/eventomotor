import { basename, dirname } from "node:path";

export const V31 = "newsletter-v3.1";
export const V31_FIRST = 20;
export const digestPattern = /^[a-f0-9]{64}$/;
export const receiptPattern = /^[A-Za-z0-9_.-]{1,120}$/;
export const internalMonthlyMax = 12_000;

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
