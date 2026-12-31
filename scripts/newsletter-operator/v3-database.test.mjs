import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { createV3Repository } from "./v3-repository.mjs";
import { executeV3Campaign, parseV3Invocation } from "./v3-engine.mjs";
import { operate } from "./core.mjs";
import { renderV3Sql } from "./render-v3-sql.mjs";
import { renderV31GuardSql } from "./render-v31-sql.mjs";
import { V31, dispatchAuthorization } from "./v31-contract.mjs";
import { inspectOperatorQuota } from "./v31-quota.mjs";
import { evaluateQuota } from "../../lib/newsletter/resend-quota.mjs";
import { NEWSLETTER_CAPACITY_V3 as capacityPolicy } from "../../lib/newsletter/capacity-policy.mjs";
import { approval, args, edition, identity, liveFixtureEnv, meta, render, usage } from "./v3-fixtures.mjs";

const migration = (name) => readFile(new URL(`../../database/migrations/${name}`, import.meta.url), "utf8");

async function createDatabase(t, v31 = false) {
  const db = new PGlite(); // in-memory only, with no host or connection string
  t.after(() => db.close());
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create table public.newsletter_subscribers (
      id uuid primary key default gen_random_uuid(), email_normalized text not null,
      region_slug text, province_slug text, status text not null default 'active',
      confirmed_at timestamptz default now(), unsubscribed_at timestamptz,
      bounced_at timestamptz, complained_at timestamptz, suppressed_at timestamptz, last_sent_at timestamptz
    );
    create table public.newsletter_preferences (subscriber_id uuid primary key, weekly_digest_enabled boolean not null default true);
    create table public.newsletter_consent_events (subscriber_id uuid not null, action text not null);
    create index fixture_consent_subscriber on public.newsletter_consent_events (subscriber_id);
    create table public.newsletter_suppressions (subscriber_id uuid not null, lifted_at timestamptz);
    create table public.newsletter_email_events (
      provider text, provider_event_id text unique, provider_message_id text,
      subscriber_id uuid, event_type text, is_permanent boolean, occurred_at timestamptz
    );
    create function public.unsubscribe_newsletter_by_token(text,text,text,text,text)
    returns text language sql as $$ select 'unused fixture'::text $$;
  `);
  // Use the real, unmodified campaign schemas, constraints, RPCs and claim logic.
  await db.exec(await migration("20260804120000_newsletter_manual_campaign_sender.sql"));
  await db.exec(await migration("20260810120000_newsletter_edition_02_personalization.sql"));
  if (v31) await db.exec(await renderV31GuardSql());
  const sql = await renderV3Sql({ edition, identity, capacityPolicy, ...(v31 ? { workflowProtocol: V31 } : {}) });
  assert.doesNotMatch(sql, /@@|2026_12_03|edition_18/);
  await db.exec(sql);
  return db;
}

const v31Meta = { ...meta, workflowProtocol: V31 };
const fallbackPolicy = { schema: "resend-v31-pro-guard-v1", overageDisabled: true,
  providerMonthlyIncluded: 50_000, internalMonthlyMax: 12_000, sendsPerSecondMax: 2,
  teamRatePerSecond: 10, legacyTestAllowance: 2, approvedAt: "2099-12-01T10:00:00Z" };
const v31Env = { ...liveFixtureEnv, NEWSLETTER_V31_POLICY: JSON.stringify(fallbackPolicy),
  NEWSLETTER_RESEND_API_KEY: "mock-credential-never-sent" };
const rejectedResponse = () => Response.json({ name: "restricted_api_key" }, { status: 401 });

test("V3.1 journal is private; Gmail proof, exact membership and budget fail closed", async (t) => {
  const db = await createDatabase(t, true);
  await seed(db, 3);
  const calls = {};
  const repo = createV3Repository(localClient(db, calls), edition, identity, V31);
  const { rows } = await db.query(`
    select has_schema_privilege('service_role','newsletter_operator_private','USAGE') as raw_usage,
      has_function_privilege('anon','public.newsletter_operator_v31(text,text,text,text,integer)','EXECUTE') as anon,
      has_function_privilege('authenticated','public.newsletter_operator_v31(text,text,text,text,integer)','EXECUTE') as authenticated,
      has_function_privilege('service_role','public.newsletter_operator_v31(text,text,text,text,integer)','EXECUTE') as allowed
  `);
  assert.deepEqual(rows[0], { raw_usage: false, anon: false, authenticated: false, allowed: true });
  const before = await repo.preview();
  assert.match(before.audienceDigest, /^[a-f0-9]{64}$/);
  await assert.rejects(repo.prepare(before), /no_retry/);
  assert.match(calls.lastSqlError, /preflight gate failed/);
  await repo.reserveTest(2);
  assert.equal(await repo.budget(), 1);
  await assert.rejects(repo.reserveTest(2), /no_retry/);
  await assert.rejects(repo.approveGmail("no-receipt"), /no_retry/);
  await repo.recordTest("fixture-receipt-99");
  await assert.rejects(repo.approveGmail("wrong-receipt"), /no_retry/);
  await repo.approveGmail("fixture-receipt-99");
  assert.equal((await repo.gmailProof()).messageId, "fixture-receipt-99");
  await db.exec("update public.newsletter_subscribers set email_normalized='changed@example.test' where email_normalized='member1@example.test'");
  const changed = await repo.preview();
  assert.equal(changed.eligibleCount, before.eligibleCount);
  assert.equal(changed.nationalCount, before.nationalCount);
  assert.notEqual(changed.audienceDigest, before.audienceDigest);
  assert.notEqual(dispatchAuthorization(v31Meta, before), dispatchAuthorization(v31Meta, changed));
  await assert.rejects(repo.prepare(before), /no_retry/);
  assert.equal((await repo.preview()).campaignStatus, "not_created");
  await repo.prepare(changed);
  const frozen = await repo.audit();
  assert.equal(frozen.audienceDigest, changed.audienceDigest);
  await assert.rejects(repo.startSend(frozen, 11_980), /no_retry/);
  assert.match(calls.lastSqlError, /budget exhausted/);
  assert.equal((await repo.audit()).campaignStatus, "prepared");
  await repo.startSend(frozen, 2);
  assert.equal(await repo.budget(), 4);
  await assert.rejects(repo.startSend(frozen, 2), /no_retry/);
  await db.exec("update public.newsletter_subscribers set email_normalized='changed-' || email_normalized");
  await assert.rejects(repo.claim(frozen.campaignId, "f".repeat(64)), /no_retry/);
  assert.match(calls.lastSqlError, /approved recipient changed/);
  assert.equal((await repo.audit()).sendingCount, 0);
  assert.equal(await repo.budget(), 4);
});

for (const count of [466, 2000]) {
  test(`V3.1 protected Gmail and single dispatch freeze, send and reconcile ${count}`, { timeout: 120_000 }, async (t) => {
    const db = await createDatabase(t, true);
    await seed(db, count);
    const calls = {};
    const repo = createV3Repository(localClient(db, calls), edition, identity, V31);
    const addresses = new Set(), keys = new Set(), tokens = new Set();
    const provider = { sendEmail(payload) {
      assert.equal(payload.to.length, 1);
      assert.equal(payload.cc, undefined);
      assert.equal(payload.bcc, undefined);
      assert.match(payload.to[0], /@example\.test$/);
      assert.ok(!addresses.has(payload.to[0]));
      assert.ok(!keys.has(payload.idempotencyKey));
      const token = /newsletter\/unsubscribe\?token=([\w-]{43})/.exec(payload.html)?.[1];
      assert.ok(token && !tokens.has(token));
      addresses.add(payload.to[0]);
      keys.add(payload.idempotencyKey);
      tokens.add(token);
      return { status: "accepted", providerMessageId: `mock-${addresses.size}` };
    } };
    let ms = 0, testCalls = 0, workerCalls = 0, quotaCalls = 0, assetsChecked = 0, linksChecked = 0;
    const clock = { now: () => ms, sleep: async (value) => { ms += value; } };
    const quota = (n) => {
      quotaCalls++;
      return inspectOperatorQuota({ meta: v31Meta, count: n, budget: repo.budget, env: v31Env, fetchImpl: rejectedResponse });
    };
    let inputApproval;
    const adapter = {
      meta: async () => v31Meta, quota: (_m, n) => quota(n),
      preview: async () => ({ identity, summary: await repo.preview() }), audit: () => repo.audit(),
      verifyLinks: async () => { linksChecked++; }, verifyAssets: async () => { assetsChecked++; },
      test: async () => { testCalls++; return { status: "accepted", messageId: "mock-gmail-99" }; },
      reserveTest: (_m, buffer) => repo.reserveTest(buffer), recordTest: (_m, id) => repo.recordTest(id),
      approveGmail: (_m, id) => repo.approveGmail(id), gmailProof: () => repo.gmailProof(),
      dispatch(_m, before) {
        workerCalls++;
        return executeV3Campaign({
          input: parseV3Invocation(JSON.stringify({ ...args, action: "dispatch", before, meta: v31Meta, approval: inputApproval })),
          meta: v31Meta, repo, quota, provider, render, env: v31Env, clock,
        });
      },
    };
    // Three mock gates: approved editorial identity (before issuing TEST),
    // approved Gmail receipt, and one approval for the exact audience.
    const testResult = await operate("test", adapter, { ...args, approval: `TEST:${identity.editionKey}:${identity.contentManifestDigest}` });
    const gmail = await operate("approve-gmail", adapter, { ...args, approval: testResult.gmailApproval });
    assert.ok(gmail.gmailApproved);
    assert.ok(gmail.readyToDispatch);
    inputApproval = gmail.dispatchAuthorization;
    assert.equal(inputApproval, dispatchAuthorization(v31Meta, gmail.preview));
    const previewCalls = calls.preview_newsletter_campaign_edition_99;
    const result = await operate("dispatch", adapter, { ...args, approval: inputApproval });
    assert.equal(result.dispatch.preparedOnce, true);
    assert.equal(result.dispatch.sentOnce, true);
    assert.equal(result.dispatch.campaignId, result.audit.campaignId);
    assert.equal(result.audit.audienceDigest, gmail.preview.audienceDigest);
    assert.equal(result.audit.deliveryCount, count);
    assert.equal(result.audit.acceptedCount, count);
    assert.equal(result.audit.campaignStatus, "completed");
    assert.deepEqual([result.audit.nationalCount, result.audit.madridCount], [count - Math.floor(count / 10), Math.floor(count / 10)]);
    assert.deepEqual([result.audit.preparedCount, result.audit.sendingCount, result.audit.failedCount, result.audit.unknownCount], [0, 0, 0, 0]);
    assert.equal(result.dispatch.quota.QUOTA_REAL, "NOT_VERIFIED");
    assert.equal(await repo.budget(), count + 1);
    assert.equal(workerCalls, 1);
    assert.equal(quotaCalls, 3); // one per gate, not separate checks for prepare and send
    assert.equal(assetsChecked, 3);
    assert.equal(linksChecked, 3);
    assert.equal(calls.preview_newsletter_campaign_edition_99 - previewCalls, 1);
    await assert.rejects(operate("dispatch", adapter, { ...args, approval: inputApproval }),
      (error) => error.code === "dispatch_uncertain_no_retry" && error.audit?.campaignStatus === "completed");
    assert.equal(calls.prepare_newsletter_campaign_edition_99, 1);
    assert.equal(calls.start_send_newsletter_campaign_edition_99, 1);
    assert.equal(calls.claim_newsletter_campaign_delivery_edition_99, count);
    assert.equal(addresses.size, count);
    assert.equal(testCalls, 1);
  });
}

test("dispatch refuses changed membership and never continues past an uncertain prepare", async (t) => {
  const db = await createDatabase(t, true);
  await seed(db, 3);
  const calls = {};
  const repo = createV3Repository(localClient(db, calls), edition, identity, V31);
  const execute = async ({ before, provider, quota, repository = repo, clock }) =>
    executeV3Campaign({ input: parseV3Invocation(JSON.stringify({ ...args, action: "dispatch", before,
      approval: dispatchAuthorization(v31Meta, before), meta: v31Meta })),
    meta: v31Meta, repo: repository, quota, provider, render, env: v31Env, clock });
  let sendCalls = 0;
  const provider = { sendEmail() { sendCalls++; throw new Error("no_mail_expected"); } };
  const quota = async (count) => evaluateQuota({ usage, count, source: "fixture" });
  const before = await repo.preview();
  assert.equal((await execute({ before, provider, quota })).reason, "gmail_review_missing");
  await repo.reserveTest(null);
  await repo.recordTest("mock-receipt");
  await repo.approveGmail("mock-receipt");
  const insufficient = await execute({ before, provider, quota: async () => ({ status: "blocked", reason: "included_quota_insufficient_no_overage" }) });
  assert.equal(insufficient.status, "blocked_before_prepare");
  assert.equal(insufficient.reason, "resend_capacity_not_ready");
  await db.exec("update public.newsletter_subscribers set email_normalized='changed@example.test' where email_normalized='member1@example.test'");
  const changed = await repo.preview();
  assert.equal(changed.eligibleCount, before.eligibleCount);
  assert.equal((await execute({ before, provider, quota })).reason, "dispatch_authorization_or_audience_changed");
  assert.equal(calls.prepare_newsletter_campaign_edition_99, undefined);
  const losePrepareResponse = { ...repo, async prepare(p) {
    await repo.prepare(p);
    throw new Error("mock_prepare_connection_lost");
  } };
  await assert.rejects(execute({ before: changed, provider, quota, repository: losePrepareResponse }), /mock_prepare_connection_lost/);
  const audited = await repo.audit();
  assert.equal(audited.campaignStatus, "prepared");
  assert.equal(audited.preparedCount, 3);
  assert.equal(audited.audienceDigest, changed.audienceDigest);
  await assert.rejects(execute({ before: changed, provider, quota }), /campaign_not_fresh/);
  assert.equal(calls.prepare_newsletter_campaign_edition_99, 1);
  assert.equal(calls.start_send_newsletter_campaign_edition_99, undefined);
  assert.equal(sendCalls, 0);
});

test("dispatch audits provider uncertainty and does not retry or continue the batch", async (t) => {
  const db = await createDatabase(t, true);
  await seed(db, 3);
  const calls = {};
  const repo = createV3Repository(localClient(db, calls), edition, identity, V31);
  await repo.reserveTest(null);
  await repo.recordTest("mock-receipt");
  await repo.approveGmail("mock-receipt");
  const before = await repo.preview();
  const dispatchToken = dispatchAuthorization(v31Meta, before);
  let sendCalls = 0, time = 0;
  const adapter = {
    meta: async () => v31Meta, audit: () => repo.audit(),
    verifyLinks: async () => {}, verifyAssets: async () => {},
    dispatch: (_meta, scope) => executeV3Campaign({
      input: parseV3Invocation(JSON.stringify({ ...args, action: "dispatch", before: scope,
        approval: dispatchToken, meta: v31Meta })),
      meta: v31Meta, repo, render, env: v31Env,
      quota: async (count) => evaluateQuota({ usage, count, source: "fixture" }),
      provider: { sendEmail() { sendCalls++; throw new Error("mock_provider_connection_lost"); } },
      clock: { now: () => time, sleep: async (ms) => { time += ms; } },
    }),
  };
  for (let attempt = 0; attempt < 2; attempt++) {
    await assert.rejects(operate("dispatch", adapter, { ...args, approval: dispatchToken }),
      (error) => error.code === "dispatch_uncertain_no_retry" && error.audit?.unknownCount === 1 && error.audit?.preparedCount === 2);
  }
  assert.equal(calls.prepare_newsletter_campaign_edition_99, 1);
  assert.equal(calls.start_send_newsletter_campaign_edition_99, 1);
  assert.equal(calls.claim_newsletter_campaign_delivery_edition_99, 1);
  assert.equal(sendCalls, 1);
});

async function seed(db, count) {
  await db.query(`
    with people as (
      insert into public.newsletter_subscribers(email_normalized, region_slug)
      select 'member' || g || '@example.test',
        case when g % 10 = 0 then 'comunidad-de-madrid' else null end
      from generate_series(1, $1::integer) g returning id
    ), preferences as (
      insert into public.newsletter_preferences(subscriber_id) select id from people
    ) insert into public.newsletter_consent_events(subscriber_id, action)
      select id, 'confirmed' from people
  `, [count]);
}

function localClient(db, log) {
  return { rpc(name, payload) {
    assert.match(name, /^[a-z0-9_]+$/);
    assert.ok(Object.keys(payload).every((key) => /^[a-z0-9_]+$/.test(key)));
    log[name] = (log[name] ?? 0) + 1;
    return { retry(mode) {
      assert.equal(mode, false);
      return { async abortSignal(signal) {
        assert.ok(signal instanceof AbortSignal);
        const args = Object.keys(payload).map((key, i) => `${key} => $${i + 1}`);
        try {
          const result = await db.query(`select * from public.${name}(${args.join(", ")})`, Object.values(payload));
          // PostgREST transmits timestamp values as JSON strings, not Date objects.
          return { data: JSON.parse(JSON.stringify(result.rows)), error: null };
        } catch (error) {
          log.lastSqlError = error.message;
          return { data: null, error };
        }
      } };
    } };
  } };
}

test("isolated PostgreSQL + operator + V3 runner reconcile 2,000 once, with measured logical timing", { timeout: 120_000 }, async (t) => {
  const db = await createDatabase(t);
  await seed(db, 2_000);
  const rpcCalls = {};
  const repo = createV3Repository(localClient(db, rpcCalls), edition, identity);
  let time = 0, last = -Infinity;
  const timestamps = [];
  const clock = { now: () => time, sleep: async (ms) => { time += ms; } };
  const addLatency = (operation, ms) => {
    const original = repo[operation];
    repo[operation] = async (...parameters) => { time += ms; return original(...parameters); };
  };
  for (const [operation, delay] of [["claim", 400], ["accepted", 400], ["audit", 450]]) addLatency(operation, delay);
  const recipients = new Set(), keys = new Set(), tokens = new Set();
  const variants = { national: 0, madrid: 0 };
  const provider = { sendEmail(payload) {
    assert.equal(payload.to.length, 1);
    assert.equal(payload.cc, undefined);
    assert.equal(payload.bcc, undefined);
    assert.match(payload.to[0], /@example\.test$/);
    assert.ok(!recipients.has(payload.to[0]));
    assert.ok(!keys.has(payload.idempotencyKey));
    const token = /token=([\w-]{43})/.exec(payload.text)?.[1];
    assert.ok(token && !tokens.has(token));
    assert.ok(payload.html.includes(token));
    tokens.add(token);
    keys.add(payload.idempotencyKey);
    recipients.add(payload.to[0]);
    variants[payload.text.split(" ")[0]]++;
    assert.ok(time - last >= 501);
    timestamps.push(last = time);
    time += 700;
    return { status: "accepted", providerMessageId: `mock-${recipients.size}` };
  } };
  const quota = async (count) => evaluateQuota({ usage, count, source: "fixture" });
  const run = (action, before) => executeV3Campaign({
    input: parseV3Invocation(JSON.stringify({ ...args, action, before, meta,
      approval: approval(action, before.deliveryCount, before.campaignId) })),
    meta, repo, quota, provider, render, env: liveFixtureEnv, clock,
  });
  const adapter = {
    meta: async () => meta, quota: (_meta, count) => quota(count),
    preview: async () => ({ identity, summary: await repo.preview() }), audit: () => repo.audit(),
    verifyLinks: async () => {}, verifyAssets: async () => {},
    prepare: (_m, before) => run("prepare", before), send: (_m, before) => run("send", before),
  };
  const frozen = await operate("prepare", adapter, { ...args, approval: approval("prepare") });
  assert.equal(frozen.audit.deliveryCount, 2_000);
  assert.deepEqual([frozen.audit.nationalCount, frozen.audit.madridCount], [1_800, 200]);
  await assert.rejects(operate("prepare", adapter, { ...args, approval: approval("prepare") }), /campaign_not_fresh/);
  const proof = approval("send", 2_000, frozen.audit.campaignId);
  const sent = await operate("send", adapter, { ...args, approval: proof });
  assert.equal(sent.audit.campaignStatus, "completed");
  assert.equal(sent.audit.acceptedCount, 2_000);
  assert.deepEqual([sent.audit.preparedCount, sent.audit.failedCount, sent.audit.unknownCount], [0, 0, 0]);
  assert.deepEqual(variants, { national: 1_800, madrid: 200 });
  assert.deepEqual([recipients.size, keys.size, tokens.size], [2_000, 2_000, 2_000]);
  assert.equal(rpcCalls.prepare_newsletter_campaign_edition_99, 1);
  assert.equal(rpcCalls.start_send_newsletter_campaign_edition_99, 1);
  assert.equal(rpcCalls.claim_newsletter_campaign_delivery_v2, 2_000);
  assert.equal(rpcCalls.record_newsletter_campaign_delivery_accepted, 2_000);
  await assert.rejects(operate("send", adapter, { ...args, approval: proof }), /campaign_not_prepared/);
  const terminal = await db.query(`
    select count(*)::integer as total, count(distinct token_hash)::integer as unique_hashes
    from public.newsletter_campaign_unsubscribe_tokens
  `);
  assert.deepEqual(terminal.rows[0], { total: 2_000, unique_hashes: 2_000 });
  assert.ok(time > 2_990_000 && time < 3_040_000);
  t.diagnostic(`Logical clock (400 ms claim + 700 ms Resend + 400 ms persist): ${time} ms for 2,000; provider network calls: 0.`);
});

test("SQL cap, sealed identity, ACL, revoked eligibility and atomic ownership reject unsafe operations", async (t) => {
  const db = await createDatabase(t);
  await seed(db, 2_001);
  const calls = {};
  const repo = createV3Repository(localClient(db, calls), edition, identity);
  const sqlRole = await db.query(`
    select proname,
      has_function_privilege('anon', oid, 'execute') as anon,
      has_function_privilege('authenticated', oid, 'execute') as authenticated,
      has_function_privilege('service_role', oid, 'execute') as service
    from pg_proc where proname like '%newsletter_campaign_edition_99'
  `);
  assert.equal(sqlRole.rows.length, 4);
  assert.ok(sqlRole.rows.every((row) => row.service && !row.anon && !row.authenticated));
  const tooLarge = await repo.preview();
  assert.equal(tooLarge.eligibleCount, 2_001);
  await assert.rejects(repo.prepare(tooLarge), /no_retry/);
  assert.match(calls.lastSqlError, /preflight gate failed/);
  assert.equal((await repo.preview()).campaignStatus, "not_created");
  const otherIdentity = createV3Repository(localClient(db, calls), edition, { ...identity, htmlSha256: "f".repeat(64) });
  await assert.rejects(otherIdentity.preview(), /no_retry/);
  assert.match(calls.lastSqlError, /invalid .* identity/);
  // Change eligibility before freeze: old expected count must now be rejected by SQL.
  await db.exec("update public.newsletter_subscribers set unsubscribed_at = now() where email_normalized in ('member2001@example.test', 'member2000@example.test')");
  await assert.rejects(repo.prepare({ ...tooLarge, eligibleCount: 2_000, nationalCount: 1_800, madridCount: 200 }), /no_retry/);
  // Use a tiny snapshot to verify duplicate detection and actual shared revalidation after freeze.
  await db.exec("update public.newsletter_subscribers set suppressed_at = now() where email_normalized not in ('member1@example.test','member2@example.test')");
  await db.exec(`
    with duplicate as (
      insert into public.newsletter_subscribers(email_normalized) values ('member2@example.test') returning id
    ), preferences as (
      insert into public.newsletter_preferences(subscriber_id) select id from duplicate
    ) insert into public.newsletter_consent_events(subscriber_id, action) select id, 'confirmed' from duplicate
  `);
  const withDuplicate = await repo.preview();
  assert.equal(withDuplicate.eligibleCount, 3);
  assert.equal(withDuplicate.duplicateCount, 1);
  await assert.rejects(repo.prepare(withDuplicate), /no_retry/);
  await db.exec(`
    update public.newsletter_preferences set weekly_digest_enabled = false
    where subscriber_id in (select id from public.newsletter_subscribers where email_normalized = 'member2@example.test'
      order by id limit 1);
  `);
  const baseline = await repo.preview();
  assert.equal(baseline.eligibleCount, 2);
  await repo.prepare(baseline);
  const frozen = await repo.audit();
  await assert.rejects(repo.startSend({ ...frozen, deliveryCount: 3 }), /no_retry/);
  assert.equal((await repo.audit()).campaignStatus, "prepared");
  await repo.startSend(frozen);
  await assert.rejects(repo.startSend(frozen), /no_retry/);
  // Both frozen subscribers lose consent or are suppressed before a claim.
  await db.exec(`delete from public.newsletter_consent_events where subscriber_id in
    (select id from public.newsletter_subscribers where email_normalized = 'member1@example.test');
    insert into public.newsletter_suppressions (subscriber_id)
    select id from public.newsletter_subscribers where email_normalized = 'member2@example.test';
  `);
  assert.equal(await repo.claim(frozen.campaignId, "f".repeat(64)), null);
  const after = await repo.audit();
  assert.equal(after.failedCount, 2);
  assert.equal(after.acceptedCount, 0);
  assert.equal(after.deliveryCount, 2);
  assert.notEqual(after.campaignStatus, "completed");
  assert.equal(calls.record_newsletter_campaign_delivery_accepted, undefined);
});

test("isolated cloud approval journal gates the existing V3.1 engine and reconciles 500 simulated deliveries", { timeout: 120_000 }, async (t) => {
  const db = await createDatabase(t, true);
  await seed(db, 500);
  const candidate = await readFile(new URL("../../docs/newsletter/cloud-control-candidate.sql.template", import.meta.url), "utf8");
  const guard = "do $$ begin raise exception 'CLOUD_CONTROL_CANDIDATE_NOT_FOR_INSTALL'; end; $$;";
  assert.equal(candidate.split(guard).length, 2);
  await db.exec(candidate.replace(guard, "")); // only in-memory PGlite
  const namespace = 'newsletter_cloud_private.';
  const sql = (functionName, params) => db.query(`select * from ${namespace}${functionName}(${params.map((_,i)=>`$${i+1}`).join(',')})`,params);
  const get = async (functionName, params) => (await sql(functionName, params)).rows[0];
  const claimJob = async (job) => {
    await db.exec('set role newsletter_cloud_worker');
    try { return (await sql('claim_job',[job])).rows; } finally { await db.exec('reset role'); }
  };
  await sql('register_edition',[identity.editionKey,edition,identity.contentManifestDigest,'f'.repeat(40)]);
  const calls = {};
  const repo = createV3Repository(localClient(db, calls), edition, identity, V31);
  const testAuthorization = `TEST:${identity.editionKey}:${identity.contentManifestDigest}`;
  const expires = new Date(Date.now()+10*60_000).toISOString();
  const testJob = (await get('authorize_test',[identity.editionKey,testAuthorization,expires])).authorize_test;
  const [testClaim] = await claimJob(testJob);
  assert.equal(testClaim.approval,testAuthorization);
  assert.deepEqual(await claimJob(testJob),[]);
  await repo.reserveTest(null);
  await repo.recordTest('mock-cloud-gmail'); // fake provider receipt, no mail adapter
  await sql('record_test',[testJob,testClaim.claim_token,'mock-cloud-gmail']);
  const gmailAuthorization = `GMAIL:${identity.editionKey}:${identity.contentManifestDigest}:mock-cloud-gmail`;
  await sql('approve_gmail',[identity.editionKey,gmailAuthorization]);
  await repo.approveGmail('mock-cloud-gmail'); // production wiring must make the two approval records atomic
  const before = await repo.preview();
  const authorization=dispatchAuthorization(v31Meta,before);
  const job=(await get('authorize_dispatch',[identity.editionKey,authorization,500,450,50,before.audienceDigest,expires])).authorize_dispatch;
  const [c]=await claimJob(job);
  assert.equal(c.approval,authorization);
  assert.deepEqual(await claimJob(job),[]);
  await assert.rejects(sql('record_completed_dispatch',[job,c.claim_token]),/dispatch completion not reconciled/);
  let time=0, last=-Infinity;
  const seen=new Set(), uniq=new Set();
  const provider={ sendEmail(payload) {
    assert.equal(payload.to.length,1); assert.match(payload.to[0],/@example\.test$/);
    assert.ok(!seen.has(payload.to[0])); assert.ok(!uniq.has(payload.idempotencyKey));
    assert.ok(time-last>=501); last=time; seen.add(payload.to[0]); uniq.add(payload.idempotencyKey);
    return {status:'accepted',providerMessageId:`cloud-mock-${seen.size}`};
  }};
  const clock={now:()=>time,sleep:async(ms)=>{time+=ms;}};
  const result=await executeV3Campaign({ input:parseV3Invocation(JSON.stringify({ ...args,action:'dispatch',before,meta:v31Meta,approval:c.approval })),
    meta:v31Meta,repo,quota:async(count)=>evaluateQuota({usage,count,source:'fixture'}),provider,render,env:v31Env,clock });
  assert.equal(result.preparedOnce,true); assert.equal(result.sentOnce,true);
  assert.equal(seen.size,500); assert.equal(calls.prepare_newsletter_campaign_edition_99,1); assert.equal(calls.start_send_newsletter_campaign_edition_99,1);
  await sql('record_completed_dispatch',[job,c.claim_token]);
  assert.equal((await db.query(`select state from ${namespace}editions where campaign_key=$1`,[identity.editionKey])).rows[0].state,'completed');
  assert.equal((await repo.audit()).acceptedCount,500);
  assert.deepEqual(await claimJob(job),[]);
  await assert.rejects(sql('record_completed_dispatch',[job,c.claim_token]),/dispatch claim mismatch/);
});

test("accepted-but-lost provider response stays blocked after simulated 25 hours, with no second POST", async t => {
  const db=await createDatabase(t,true); await seed(db,3);
  const candidate=await readFile(new URL('../../docs/newsletter/cloud-control-candidate.sql.template',import.meta.url),'utf8');
  await db.exec(candidate.replace("do $$ begin raise exception 'CLOUD_CONTROL_CANDIDATE_NOT_FOR_INSTALL'; end; $$;",''));
  const ns='newsletter_cloud_private.';
  const q=(name,p)=>db.query(`select * from ${ns}${name}(${p.map((_,i)=>`$${i+1}`).join(',')})`,p);
  const first=async(name,p)=>(await q(name,p)).rows[0];
  const expires=new Date(Date.now()+10*60_000).toISOString();
  const digest=identity.contentManifestDigest, key=identity.editionKey;
  await q('register_edition',[key,edition,digest,'f'.repeat(40)]);
  const calls={}; const repo=createV3Repository(localClient(db,calls),edition,identity,V31);
  const testJob=(await first('authorize_test',[key,`TEST:${key}:${digest}`,expires])).authorize_test;
  const testClaim=await first('claim_job',[testJob]);
  await repo.reserveTest(null); await repo.recordTest('mock-receipt');
  await q('record_test',[testJob,testClaim.claim_token,'mock-receipt']);
  await q('approve_gmail',[key,`GMAIL:${key}:${digest}:mock-receipt`]); await repo.approveGmail('mock-receipt');
  const before=await repo.preview(); const authorization=dispatchAuthorization(v31Meta,before);
  const job=(await first('authorize_dispatch',[key,authorization,3,3,0,before.audienceDigest,expires])).authorize_dispatch;
  const c=await first('claim_job',[job]); let providerAccepts=0, time=0;
  const provider={sendEmail(payload) { assert.match(payload.to[0],/@example\.test$/); providerAccepts++; throw new Error('simulated_loss_after_provider_acceptance'); }};
  const invoke=()=>executeV3Campaign({ input:parseV3Invocation(JSON.stringify({ ...args,action:'dispatch',before,meta:v31Meta,approval:c.approval })),meta:v31Meta,repo,
    quota:async(count)=>evaluateQuota({usage,count,source:'fixture'}),provider,render,env:v31Env,clock:{now:()=>time,sleep:async(ms)=>{time+=ms;}} });
  await assert.rejects(invoke(),/provider_connection_unknown_no_retry/);
  const audit=await repo.audit(); assert.equal(audit.unknownCount,1); assert.equal(providerAccepts,1);
  // Simulate process loss before the cloud ledger learned the outcome and a restart past the provider's 24h idempotency window.
  await db.query(`update ${ns}jobs set claimed_at=claimed_at-interval '25 hours',expires_at=expires_at-interval '25 hours' where job_id=$1`,[job]);
  await db.exec('set role newsletter_cloud_worker');
  try { assert.deepEqual((await q('claim_job',[job])).rows,[]); } finally { await db.exec('reset role'); }
  await assert.rejects(q('authorize_dispatch',[key,authorization,3,3,0,before.audienceDigest,expires]),/dispatch authorization rejected/);
  await q('mark_uncertain',[job,c.claim_token]);
  assert.deepEqual((await q('claim_job',[job])).rows,[]);
  assert.equal((await db.query(`select state from ${ns}jobs where job_id=$1`,[job])).rows[0].state,'uncertain');
  assert.equal(providerAccepts,1);
  assert.equal((await repo.audit()).unknownCount,1);
});
