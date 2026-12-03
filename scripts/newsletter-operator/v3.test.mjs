import assert from "node:assert/strict";
import { test } from "node:test";
import { executeV3Campaign, parseV3Invocation } from "./v3-engine.mjs";
import { operate, validateAudit } from "./core.mjs";
import { runChildOnce } from "./runner-process.mjs";
import { assertCapacity, capacityDiagnostic, LEGACY_CAPACITY, NEWSLETTER_CAPACITY_V3 as policy, resolveCapacityPolicy, V3_TIMING } from "../../lib/newsletter/capacity-policy.mjs";
import { evaluateQuota, inspectResendQuota } from "../../lib/newsletter/resend-quota.mjs";
import { approval, args, identity, key, liveFixtureEnv, meta, prepared, render, summary, usage } from "./v3-fixtures.mjs";

const counts = [0, 447, 499, 500, 501, 1_000, 1_999, 2_000, 2_001];
const approvedQuota = (count) => evaluateQuota({ usage, count, source: "mock" });

test("operator, parser and audit use the exact legacy or V3 boundaries; read-only reports excess", async () => {
  for (const [edition, p] of [[18, LEGACY_CAPACITY], [99, policy]]) {
    const m = { ...meta, edition, capacityPolicy: edition === 18 ? undefined : policy };
    for (const count of counts) {
      const before = summary(count);
      const a = prepared(count);
      const f = { meta: async () => m, preview: async () => ({ identity, summary: before }),
        verifyAssets: async () => {}, verifyLinks: async () => {}, quota: async () => ({ status: "ready" }) };
      if (count > p.maxRecipients && edition === 18) {
        await assert.rejects(operate("preview", f, { ...args, edition }), /preview_audience_gate/);
      } else {
        const out = await operate("preview", f, { ...args, edition });
        assert.equal(out.readyToPrepare, count > 0 && count <= p.maxRecipients);
        assert.equal(out.preview.eligibleCount, count);
        if (edition === 99) assert.equal(out.capacity.excess, Math.max(0, count - 2_000));
      }
      if (count > 0 && count <= p.maxRecipients) {
        assert.doesNotThrow(() => assertCapacity(p, count));
        assert.doesNotThrow(() => validateAudit(a, m));
      } else {
        assert.throws(() => assertCapacity(p, count), /audience_capacity/);
        assert.throws(() => validateAudit(a, m), /snapshot_inconsistent/);
      }
      if (edition === 99) {
        const parse = () => parseV3Invocation(JSON.stringify({ ...args, action: "send", meta, before: a, approval: approval("send", count) }));
        if (count > 0 && count <= 2_000) assert.equal(parse().before.deliveryCount, count);
        else assert.throws(parse, /audience_capacity/);
      }
    }
  }
  for (const [n, level] of [[1_599, "none"], [1_600, "preventive"], [1_800, "priority_review"],
    [2_000, "capacity_exhausted"], [2_001, "over_capacity"]]) {
    assert.equal(capacityDiagnostic(policy, n).warning, level);
  }
  assert.throws(() => parseV3Invocation(JSON.stringify({ ...args, action: "send", meta, before: prepared(1), limit: 3_000, approval: approval("send") })), /v3_invocation_input_invalid/);
});

test("future edition fails closed with missing, unknown or mismatched policy or RPC contract", async () => {
  for (const p of [undefined, LEGACY_CAPACITY, { ...policy, maxRecipients: 2_001 }]) {
    assert.throws(() => resolveCapacityPolicy(99, p), /capacity_policy_missing_or_mismatch/);
  }
  const before = { ...summary(500), capacityPolicy: LEGACY_CAPACITY };
  await assert.rejects(operate("status", { meta: async () => meta,
    preview: async () => ({ identity, summary: before }) }, args), /rpc_capacity_policy_mismatch/);
  assert.throws(() => validateAudit({ ...prepared(500), capacityPolicy: undefined }, meta), /rpc_capacity_policy_mismatch/);
});

test("quota uses both windows, included allowance and a conservative provider rate, with explicit traffic margin", () => {
  assert.deepEqual(approvedQuota(2_000), { status: "ready", source: "mock", dailyRemaining: null,
    monthlyRemaining: 5_000, reservedEmails: 100, intervalMs: 501, rateWindowMs: 1000, plannedMs: 6_120_000 });
  const evalQuota = (data, otherEmails = 0) => evaluateQuota({ usage: data, count: 2_000, source: "mock", otherEmails });
  const withDaily = { ...usage, emails: { ...usage.emails, daily: { used: 1, limit: 2_100 } } };
  assert.equal(evalQuota(withDaily).reason, "included_quota_insufficient_no_overage");
  assert.equal(evalQuota(usage, 3_001).reason, "included_quota_insufficient_no_overage");
  assert.equal(evalQuota({ ...usage, emails: { ...usage.emails, monthly: { used: 0, limit: null } } }).status, "blocked");
  assert.equal(evalQuota({ ...usage, rate_limit: { limit: 2, duration: "5000ms" } }).reason, "rate_cannot_fit_send_budget");
  assert.equal(evalQuota({ ...usage, rate_limit: { limit: 1, duration: "1000ms" } }).status, "blocked");
  assert.equal(evalQuota({ ...usage, rate_limit: { limit: 2, duration: "1000ms" } }).intervalMs, 1001);
});

test("usage API is one bounded GET; permission fallback is fresh, campaign-specific and cannot disguise 429", async () => {
  const calls = [];
  const base = { apiKey: "fixture_credential_never_real", campaignKey: key, count: 2_000, now: () => Date.parse("2099-12-03T11:20:00Z") };
  const fetchWith = (status, data) => async (url, opts) => {
    assert.equal(url, "https://api.resend.com/usage");
    assert.equal(opts.method, "GET");
    assert.equal(opts.redirect, "error");
    assert.ok(opts.signal instanceof AbortSignal);
    calls.push(status);
    return new Response(data === undefined ? null : JSON.stringify(data), { status });
  };
  assert.equal((await inspectResendQuota({ ...base, fetchImpl: fetchWith(200, usage) })).status, "ready");
  assert.equal((await inspectResendQuota({ ...base, fetchImpl: fetchWith(401, { name: "restricted_api_key" }) })).reason, "resend_usage_requires_dashboard_evidence");
  const evidence = { schema: "resend-dashboard-v1", campaignKey: key, observedAt: "2099-12-03T11:17:00Z",
    confirmedSameTeam: true, includesPlannedOtherTraffic: true, plannedOtherEmails: 55, usage };
  assert.equal((await inspectResendQuota({ ...base, evidence, fetchImpl: fetchWith(401, { name: "restricted_api_key" }) })).source, "operator_dashboard_attestation");
  assert.equal((await inspectResendQuota({ ...base, evidence, fetchImpl: fetchWith(403, { name: "suspended_api_key" }) })).reason, "resend_usage_credential_rejected");
  assert.equal((await inspectResendQuota({ ...base, evidence, fetchImpl: fetchWith(429) })).reason, "resend_usage_rate_limited");
  assert.equal((await inspectResendQuota({ ...base, evidence: { ...evidence, campaignKey: "wrong" } })).reason, "dashboard_evidence_invalid_or_expired");
  assert.equal((await inspectResendQuota({ ...base, evidence: { ...evidence, observedAt: "2099-12-03T11:14:00Z" } })).reason, "dashboard_evidence_invalid_or_expired");
  assert.equal((await inspectResendQuota({ ...base, evidence, fetchImpl: fetchWith(200, { fixture: "x".repeat(20_000) }) })).reason, "resend_usage_unavailable");
  assert.equal((await inspectResendQuota({ ...base, apiKey: undefined })).reason, "resend_credential_unavailable");
  assert.deepEqual(calls, [200, 401, 401, 403, 429, 200]);
});

function failureFixture() {
  const before = prepared(2);
  let state = before;
  const calls = [];
  let time = 0;
  const clock = { now: () => time, sleep: async (ms) => { time += ms; } };
  const repo = {
    audit: async () => state,
    startSend: async () => { calls.push("start"); return state = { ...state, campaignStatus: "sending" }; },
    claim: async (id) => {
      calls.push("claim");
      const deliveryId = "11111111-2222-4333-8444-555555555555";
      return { campaignId: id, deliveryId, claimId: deliveryId, subscriberId: deliveryId,
        contentVariant: "national", recipientEmail: "fixture@example.test", attemptCount: 1,
        idempotencyKey: `newsletter/${id}/${deliveryId}/1` };
    },
    accepted: async () => { calls.push("accepted"); },
    failed: async () => { calls.push("failed"); },
    unknown: async () => { calls.push("unknown"); },
  };
  const options = { input: { ...args, action: "send", before, approval: approval("send", 2) }, meta,
    repo, render, env: liveFixtureEnv, quota: async () => approvedQuota(2), clock,
    provider: { sendEmail: async () => { calls.push("provider"); return { status: "accepted", providerMessageId: "mock" }; } } };
  return { options, calls, setTime: (t) => { time = t; } };
}

test("provider 429, timeout, transport interruption or persistence uncertainty stop; never retry", async () => {
  for (const [outcome, terminal] of [[{ status: "provider_error", httpStatus: 429 }, "failed"],
    [{ status: "timeout" }, "unknown"], [null, "unknown"], ["persistence", "unknown"]]) {
    const f = failureFixture();
    const { provider, repo } = f.options;
    if (outcome === "persistence") repo.accepted = async () => { throw new Error("storage"); };
    else provider.sendEmail = async () => {
      f.calls.push("provider");
      if (outcome === null) throw new Error("interrupted");
      return outcome;
    };
    await assert.rejects(executeV3Campaign(f.options), /no_retry/);
    assert.deepEqual(f.calls, ["start", "claim", "provider", terminal]);
    await assert.rejects(executeV3Campaign(f.options), /campaign_not_prepared/);
    assert.equal(f.calls.filter((x) => x === "provider").length, 1);
  }
});

test("deadline stops before claiming another recipient, retains a non-completed snapshot", async () => {
  const f = failureFixture();
  f.options.repo.accepted = async () => { f.calls.push("accepted"); f.setTime(V3_TIMING.softTimeoutMs - 20_000); };
  await assert.rejects(executeV3Campaign(f.options), /send_budget_exhausted_no_retry/);
  assert.deepEqual(f.calls, ["start", "claim", "provider", "accepted"]);
  assert.equal((await f.options.repo.audit()).campaignStatus, "sending");
});

test("hard child timeout is uncertain even after apparent output; operator audits and never relaunches", async () => {
  let launches = 0, reads = 0;
  const before = prepared(2);
  const f = {
    meta: async () => meta,
    audit: async () => (++reads === 1 ? before : { ...before, campaignStatus: "sending" }),
    verifyLinks: async () => {}, verifyAssets: async () => {}, quota: async () => approvedQuota(2),
    send: () => {
      launches++;
      return runChildOnce(process.execPath, ["-e", "console.log('apparently successful'); setInterval(() => {}, 1e4)"],
        { encoding: "utf8", timeout: 500, maxBuffer: 4096 });
    },
  };
  await assert.rejects(operate("send", f, { ...args, approval: approval("send", 2) }),
    (error) => error.code === "send_uncertain_no_retry" && error.audit?.campaignStatus === "sending");
  assert.deepEqual([launches, reads], [1, 2]);
});

test("quota failure, missing credentials, mismatched frozen snapshot and runtime guards stop before writes", async () => {
  for (const variant of ["quota", "credentials", "snapshot", "ci", "vercel"]) {
    const f = failureFixture();
    if (variant === "quota" || variant === "credentials") f.options.quota = async () => ({ status: "blocked", reason: variant });
    if (variant === "snapshot") f.options.input.before.nationalCount--;
    if (variant === "ci") f.options.env = { ...liveFixtureEnv, CI: "1" };
    if (variant === "vercel") f.options.env = { ...liveFixtureEnv, VERCEL: "1" };
    await assert.rejects(executeV3Campaign(f.options));
    assert.equal(f.calls.length, 0);
  }
});
