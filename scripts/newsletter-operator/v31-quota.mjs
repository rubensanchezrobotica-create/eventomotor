import { evaluateInternalQuota, inspectResendQuota } from "../../lib/newsletter/resend-quota.mjs";
import { isV31, quotaPolicyFromEnvironment } from "./v31-contract.mjs";

export async function inspectOperatorQuota({ meta, count, evidence, budget, env, fetchImpl }) {
  const v31 = isV31(meta.edition, meta.workflowProtocol);
  const readKey = v31 && env.NEWSLETTER_RESEND_USAGE_SAME_TEAM === "confirmed" ?
    env.NEWSLETTER_RESEND_USAGE_API_KEY : undefined;
  const limited = v31 && !readKey && typeof budget === "function" ? async (providerRate) => {
    let policy;
    try { policy = quotaPolicyFromEnvironment(env); }
    catch { return { status: "blocked", reason: "internal_budget_policy_invalid" }; }
    if (!policy) return { status: "blocked", reason: "resend_usage_requires_dashboard_evidence" };
    try { return evaluateInternalQuota({ policy, count, used: await budget(), providerRate }); }
    catch { return { status: "blocked", reason: "internal_budget_unverifiable" }; }
  } : undefined;
  const quota = await inspectResendQuota({
    count, campaignKey: meta.campaignKey, apiKey: readKey ?? env.NEWSLETTER_RESEND_API_KEY,
    evidence, restrictedFallback: limited, fetchImpl,
  });
  if (v31 && quota.source === "resend_usage_api") quota.QUOTA_REAL = "VERIFIED";
  if (v31 && quota.source === "operator_dashboard_attestation") quota.QUOTA_REAL = "HUMAN_ATTESTATION";
  return quota;
}

export function budgetBufferFor(quota) {
  if (quota?.source !== "approved_internal_budget") return null;
  if (quota.QUOTA_REAL !== "NOT_VERIFIED" || !Number.isSafeInteger(quota.legacyTestAllowance) ||
      quota.legacyTestAllowance < 0 || quota.legacyTestAllowance >= 12_000) throw new Error("internal_budget_buffer_invalid");
  return quota.legacyTestAllowance;
}
