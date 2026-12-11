import { V3_TIMING } from "./capacity-policy.mjs";

const endpoint = "https://api.resend.com/usage";
const evidenceMaxAgeMs = 5 * 60_000;
const limitBytes = 16_384;
const integer = (value) => Number.isSafeInteger(value) && value >= 0;
const blocked = (reason) => ({ status: "blocked", reason });

function remaining(window, nullable) {
  if (!integer(window?.used)) return undefined;
  if (nullable && window.limit === null) return null;
  return integer(window.limit) ? Math.max(0, window.limit - window.used) : undefined;
}

function planned(count, intervalMs) {
  const plannedMs = V3_TIMING.startupReserveMs + count * Math.max(intervalMs, V3_TIMING.planningDeliveryMs);
  return { plannedMs, fits: plannedMs + V3_TIMING.deliveryReserveMs + V3_TIMING.finalAuditReserveMs <= V3_TIMING.softTimeoutMs };
}

export function evaluateInternalQuota({ policy, count, used, providerRate }) {
  const cap = policy?.internalMonthlyMax;
  const allowances = policy?.legacyTestAllowance;
  if (!integer(count) || count < 1 || count > 2_000 || cap !== 12_000 ||
      policy?.overageDisabled !== true || policy?.providerMonthlyIncluded !== 50_000 ||
      policy?.sendsPerSecondMax !== 2 || !integer(used) || !integer(allowances) ||
      !integer(policy?.teamRatePerSecond) || policy.teamRatePerSecond < 2) {
    return blocked("internal_budget_unverifiable");
  }
  const effective = providerRate === undefined ? policy.teamRatePerSecond : Math.min(policy.teamRatePerSecond, providerRate);
  if (!integer(effective) || effective < 2) return blocked("team_rate_unverifiable");
  const intervalMs = Math.max(V3_TIMING.minimumSendIntervalMs, Math.ceil(1000 / Math.floor(effective / 2)) + 1);
  const internalRemaining = Math.max(0, cap - used - allowances);
  const reservedEmails = Math.max(25, Math.ceil(count * 0.05));
  const details = { source: "approved_internal_budget", QUOTA_REAL: "NOT_VERIFIED",
    internalMonthlyLimit: cap, internalRemaining, internalCounted: used, legacyTestAllowance: allowances,
    reservedEmails, intervalMs, rateWindowMs: 1000 };
  if (internalRemaining - count < reservedEmails) return { ...blocked("internal_monthly_budget_exhausted"), ...details };
  const { plannedMs, fits } = planned(count, intervalMs);
  return { ...(fits ? { status: "ready" } : blocked("rate_cannot_fit_send_budget")), ...details, plannedMs };
}

function providerRatePerSecond(headers) {
  const policy = headers?.get?.("ratelimit-policy");
  // Only interpret rate metadata that names its window. Never infer one from reset/remaining.
  const match = /^(\d+);\s*w=1$/.exec(policy ?? "");
  return match ? Number(match[1]) : undefined;
}

export function evaluateQuota({ usage, count, source, otherEmails = 0 }) {
  if (!integer(count) || count < 1 || !integer(otherEmails) || usage?.object !== "usage") return blocked("quota_unverifiable");
  const daily = remaining(usage.emails?.daily, true);
  const monthly = remaining(usage.emails?.monthly, false);
  const rate = usage.rate_limit;
  const duration = typeof rate?.duration === "string" && /^(\d{1,8})ms$/.exec(rate.duration);
  if (daily === undefined || monthly === undefined || !duration || !integer(rate?.limit) ||
      rate.limit < 2 || Number(duration[1]) < 1) return blocked("quota_or_team_rate_unverifiable");
  // Reserve at least half the team's request capacity; space requests strictly
  // outside the provider's window boundary. Never count future quota resets.
  const intervalMs = Math.max(V3_TIMING.minimumSendIntervalMs,
    Math.ceil(Number(duration[1]) / Math.floor(rate.limit / 2)) + 1);
  const reservedEmails = Math.max(25, Math.ceil(count * 0.05), otherEmails);
  const details = { source, dailyRemaining: daily, monthlyRemaining: monthly, reservedEmails, intervalMs, rateWindowMs: Number(duration[1]) };
  if ((daily !== null && daily - count < reservedEmails) || monthly - count < reservedEmails) {
    return { ...blocked("included_quota_insufficient_no_overage"), ...details };
  }
  const { plannedMs, fits } = planned(count, intervalMs);
  if (!fits) {
    return { ...blocked("rate_cannot_fit_send_budget"), ...details, plannedMs };
  }
  return { status: "ready", ...details, plannedMs };
}

function dashboardEvidence(evidence, campaignKey, now) {
  const seen = Date.parse(evidence?.observedAt);
  if (evidence?.schema !== "resend-dashboard-v1" || evidence.campaignKey !== campaignKey ||
      evidence.confirmedSameTeam !== true || evidence.includesPlannedOtherTraffic !== true ||
      !integer(evidence.plannedOtherEmails) || !Number.isFinite(seen) || seen > now ||
      now - seen > evidenceMaxAgeMs) return null;
  return evidence;
}

async function boundedJSON(response) {
  const reader = response.body?.getReader();
  if (!reader) throw new Error("quota_response_missing");
  let bytes = 0;
  let value = "";
  const decoder = new TextDecoder("utf-8", { fatal: true });
  try {
    for (;;) {
      const { value: chunk, done } = await reader.read();
      if (done) break;
      bytes += chunk.byteLength;
      if (bytes > limitBytes) throw new Error("quota_response_too_large");
      value += decoder.decode(chunk, { stream: true });
    }
    return JSON.parse(value + decoder.decode());
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export async function inspectResendQuota({ apiKey, evidence, campaignKey, count, restrictedFallback, fetchImpl = globalThis.fetch, now = Date.now }) {
  const dashboard = dashboardEvidence(evidence, campaignKey, now());
  if (typeof apiKey !== "string" || apiKey.length < 20 || apiKey.length > 500 || /[\s\u0000-\u001f\u007f]/.test(apiKey)) {
    return blocked("resend_credential_unavailable");
  }
  if (evidence != null && !dashboard) return blocked("dashboard_evidence_invalid_or_expired");
  try {
    const response = await fetchImpl(endpoint, {
      method: "GET", redirect: "error", signal: AbortSignal.timeout(V3_TIMING.providerTimeoutMs),
      headers: { Authorization: `Bearer ${apiKey}`, Accept: "application/json" },
    });
    if (response.status === 200) {
      const usage = await boundedJSON(response);
      return evaluateQuota({ usage, count, source: "resend_usage_api", otherEmails: dashboard?.plannedOtherEmails ?? 0 });
    }
    // Resend documents 401 restricted_api_key for sending-only keys. A
    // different 401 or 403 can be an inactive/suspended key, not a scope issue.
    if ([401, 403].includes(response.status)) {
      const error = await boundedJSON(response);
      const permissionOnly = (response.status === 401 && error?.name === "restricted_api_key") ||
        (response.status === 403 && error?.name === "invalid_permission");
      if (permissionOnly) {
        if (dashboard) return evaluateQuota({ usage: dashboard.usage, count, source: "operator_dashboard_attestation", otherEmails: dashboard.plannedOtherEmails });
        if (response.status === 401 && error?.name === "restricted_api_key" && restrictedFallback) {
          return await restrictedFallback(providerRatePerSecond(response.headers));
        }
        return blocked("resend_usage_requires_dashboard_evidence");
      }
      return blocked("resend_usage_credential_rejected");
    }
    await response.body?.cancel().catch(() => {});
    return blocked(response.status === 429 ? "resend_usage_rate_limited" : "resend_usage_unavailable");
  } catch {
    return blocked("resend_usage_unavailable");
  }
}
