import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { createV3Repository } from "./v3-repository.mjs";
import { executeV3Campaign, parseV3Invocation } from "./v3-engine.mjs";
import { operate } from "./core.mjs";
import { renderV3Sql } from "./render-v3-sql.mjs";
import { evaluateQuota } from "../../lib/newsletter/resend-quota.mjs";
import { NEWSLETTER_CAPACITY_V3 as capacityPolicy } from "../../lib/newsletter/capacity-policy.mjs";
import { approval, args, edition, identity, liveFixtureEnv, meta, render, usage } from "./v3-fixtures.mjs";

const migration = (name) => readFile(new URL(`../../database/migrations/${name}`, import.meta.url), "utf8");

async function createDatabase(t) {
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
  const sql = await renderV3Sql({ edition, identity, capacityPolicy });
  assert.doesNotMatch(sql, /@@|2026_12_03|edition_18/);
  await db.exec(sql);
  return db;
}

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
