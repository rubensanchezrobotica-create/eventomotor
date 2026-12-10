export const LEGACY_CAPACITY = Object.freeze({ version: "legacy-500", maxRecipients: 500 });
export const NEWSLETTER_CAPACITY_V3 = Object.freeze({ version: "newsletter-v3", maxRecipients: 2_000 });
export const FIRST_V3_EDITION = 19;
const LAST_LEGACY_DATE = "2026-12-03";

export function validV3Date(date) {
  if (typeof date !== "string" || !/^20\d{2}-\d{2}-\d{2}$/.test(date) || date <= LAST_LEGACY_DATE) return false;
  const parsed = new Date(`${date}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}

export const V3_TIMING = Object.freeze({
  hardTimeoutMs: 120 * 60_000,
  softTimeoutMs: 118 * 60_000,
  rpcTimeoutMs: 15_000,
  providerTimeoutMs: 10_000,
  deliveryReserveMs: 45_000,
  finalAuditReserveMs: 20_000,
  startupReserveMs: 120_000,
  planningDeliveryMs: 3_000,
  minimumSendIntervalMs: 501,
});

export function resolveCapacityPolicy(edition, declared) {
  if (!Number.isSafeInteger(edition) || edition < 1 || edition > 99) throw new Error("edition_identity_invalid");
  if (edition < FIRST_V3_EDITION && declared == null) return LEGACY_CAPACITY;
  const expected = edition < FIRST_V3_EDITION ? LEGACY_CAPACITY : NEWSLETTER_CAPACITY_V3;
  if (declared?.version !== expected.version || declared?.maxRecipients !== expected.maxRecipients) {
    throw new Error("capacity_policy_missing_or_mismatch");
  }
  return expected;
}

export function assertRpcCapacity(policy, actual) {
  if (policy !== LEGACY_CAPACITY &&
      (actual?.capacityPolicy?.version !== policy.version ||
       actual?.capacityPolicy?.maxRecipients !== policy.maxRecipients)) {
    throw new Error("rpc_capacity_policy_mismatch");
  }
}

export function capacityDiagnostic(policy, count) {
  const max = policy.maxRecipients;
  return {
    policyVersion: policy.version,
    maxRecipients: max,
    occupiedPercent: Math.round(count * 10_000 / max) / 100,
    remaining: Math.max(0, max - count),
    excess: Math.max(0, count - max),
    warning: count > max ? "over_capacity" : count === max ? "capacity_exhausted"
      : count * 10 >= max * 9 ? "priority_review" : count * 10 >= max * 8 ? "preventive" : "none",
  };
}

export function assertCapacity(policy, count) {
  if (!Number.isSafeInteger(count) || count < 1 || count > policy.maxRecipients) {
    throw new Error("audience_capacity_exceeded_or_empty");
  }
}
