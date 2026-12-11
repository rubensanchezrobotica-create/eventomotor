import assert from "node:assert/strict";
import test from "node:test";
import { inspectOperatorQuota } from "./v31-quota.mjs";
import { V31, dispatchAuthorization, approvedGmailMessage } from "./v31-contract.mjs";
import { meta, usage } from "./v3-fixtures.mjs";

const v31Meta = { ...meta, workflowProtocol: V31 };
const policy = { schema: "resend-v31-pro-guard-v1", overageDisabled: true,
  providerMonthlyIncluded: 50_000, internalMonthlyMax: 12_000, sendsPerSecondMax: 2,
  teamRatePerSecond: 10, legacyTestAllowance: 2, approvedAt: "2099-12-01T10:00:00Z" };
const env = { NEWSLETTER_RESEND_API_KEY: "mock-send-key-only-123456", NEWSLETTER_V31_POLICY: JSON.stringify(policy) };
const limited = () => Response.json({ name: "restricted_api_key" }, { status: 401 });
const get = (overrides = {}) => inspectOperatorQuota({
  meta: v31Meta, count: 466, env, budget: async () => 1_000, fetchImpl: limited, ...overrides,
});

test("exact sending-only permission error uses an administrator-approved internal budget, never claims real quota", async () => {
  let requests = 0, budgetReads = 0;
  const q = await get({ fetchImpl: (url, opts) => {
    requests++;
    assert.equal(url, "https://api.resend.com/usage");
    assert.equal(opts.method, "GET");
    assert.equal(opts.redirect, "error");
    return Response.json({ name: "restricted_api_key" }, { status: 401, headers: { "ratelimit-policy": "2;w=1" } });
  }, budget: async () => { budgetReads++; return 1_000; } });
  assert.deepEqual([requests, budgetReads], [1, 1]);
  assert.equal(q.status, "ready");
  assert.equal(q.QUOTA_REAL, "NOT_VERIFIED");
  assert.equal(q.internalRemaining, 10_998);
  assert.equal(q.intervalMs, 1001);
  assert.equal(q.monthlyRemaining, undefined);
});

test("no admin authorization, invalid policy, near-budget and legacy all fail closed", async () => {
  assert.equal((await get({ env: { NEWSLETTER_RESEND_API_KEY: env.NEWSLETTER_RESEND_API_KEY } })).reason,
    "resend_usage_requires_dashboard_evidence");
  assert.equal((await get({ env: { ...env, NEWSLETTER_V31_POLICY: JSON.stringify({ ...policy, overageDisabled: false }) } })).reason,
    "internal_budget_policy_invalid");
  assert.equal((await get({ budget: async () => 11_510 })).reason, "internal_monthly_budget_exhausted");
  assert.equal((await get({ meta })).reason, "resend_usage_requires_dashboard_evidence");
});

test("known insufficient quota, invalid/suspended key, 429 and timeout never consult fallback", async () => {
  let reads = 0;
  const common = { budget: () => { reads++; return 0; } };
  const cases = [
    [() => Response.json({ ...usage, emails: { ...usage.emails, monthly: { used: 5_999, limit: 6000 } } }), "included_quota_insufficient_no_overage"],
    [() => Response.json({ name: "invalid_api_key" }, { status: 401 }), "resend_usage_credential_rejected"],
    [() => Response.json({ name: "restricted_api_key" }, { status: 403 }), "resend_usage_credential_rejected"],
    [() => Response.json({ name: "invalid_permission" }, { status: 403 }), "resend_usage_requires_dashboard_evidence"],
    [() => Response.json({ name: "suspended_api_key" }, { status: 403 }), "resend_usage_credential_rejected"],
    [() => new Response(null, { status: 429 }), "resend_usage_rate_limited"],
    [() => { throw new DOMException("mock timeout", "TimeoutError"); }, "resend_usage_unavailable"],
  ];
  for (const [fetchImpl, reason] of cases) assert.equal((await get({ ...common, fetchImpl })).reason, reason);
  assert.equal(reads, 0);
});

test("an explicitly attested same-team usage key can read quota without changing the sending key", async () => {
  const readKey = "mock-usage-key-existing-123456";
  const optional = { ...env, NEWSLETTER_RESEND_USAGE_API_KEY: readKey };
  const q = await get({ env: { ...optional, NEWSLETTER_RESEND_USAGE_SAME_TEAM: "confirmed" }, fetchImpl: (_url, opts) => {
    assert.equal(opts.headers.Authorization, "Bearer " + readKey);
    return Response.json(usage);
  } });
  assert.equal(q.QUOTA_REAL, "VERIFIED");
  assert.equal(q.monthlyRemaining, 5000);
  assert.equal((await get({ env: optional, fetchImpl: (_url, opts) => {
    assert.equal(opts.headers.Authorization, "Bearer " + env.NEWSLETTER_RESEND_API_KEY);
    return limited();
  } })).QUOTA_REAL, "NOT_VERIFIED");
});

test("Gmail proof and proposed final authorization are tied to the exact digest, membership and territorial counts", () => {
  const before = { eligibleCount: 466, nationalCount: 437, madridCount: 29, audienceDigest: "e".repeat(64) };
  const token = dispatchAuthorization(v31Meta, before);
  assert.notEqual(dispatchAuthorization(v31Meta, { ...before, audienceDigest: "f".repeat(64) }), token);
  assert.notEqual(dispatchAuthorization(v31Meta, { ...before, nationalCount: 436, madridCount: 30 }), token);
  assert.match(token, /^DISPATCH:/);
  const prefix = `GMAIL:${meta.campaignKey}:${meta.identity.contentManifestDigest}:`;
  assert.equal(approvedGmailMessage(v31Meta, prefix + "mock-receipt"), "mock-receipt");
  assert.throws(() => approvedGmailMessage(v31Meta, prefix + "mock:another"), /authorization_missing/);
  assert.throws(() => approvedGmailMessage(v31Meta, prefix.replace(meta.identity.contentManifestDigest, "9".repeat(64)) + "mock"), /authorization_missing/);
});
