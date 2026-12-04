import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

const migration = "database/migrations/20261204110000_event_submission_notifications.sql";
const draft = {
  id: "admin-trackday-prueba", slug: "trackday-prueba", title: "Trackday de prueba",
  start_date: "2027-01-10", end_date: "2027-01-10", visible: true, featured: false, tags: [],
  discipline: "Tandas", event_status: "confirmed", data_quality: "published", vehicle_type: "coche",
  updated_at: "2026-12-04T10:00:00Z",
};

test("outbox durable y permisos en PostgreSQL aislado", async (t) => {
  const db = await PGlite.create();
  t.after(() => db.close());
  await db.exec("create role anon; create role authenticated; create role service_role bypassrls");
  const schema = await readFile("database/schema.sql", "utf8");
  // gen_random_uuid is provided by PostgreSQL core. PGlite has no external pgcrypto extension loaded.
  await db.exec(schema.replaceAll("create extension if not exists pgcrypto;", ""));
  for (const file of ["add_event_v2_minimal_fields.sql", "add-event-vehicle-type.sql"]) {
    await db.exec(await readFile("database/migrations/" + file, "utf8"));
  }
  await db.exec("alter table public.events enable row level security");
  await db.exec("grant usage on schema public to service_role; grant select, insert, update on public.events, public.event_submissions to service_role");
  const value = async <T>(query: string, values: unknown[] = []) => (await db.query<{ value: T }>(query, values)).rows[0].value;
  await db.exec(`
    create table public.newsletter_test_sentinel (state text not null);
    insert into public.newsletter_test_sentinel values ('untouched');
    insert into public.events (id,slug,title,start_date) values ('historic','historic','Anterior','2026-03-10');
    insert into public.event_submissions (event_name,source_url,contact_email,status,created_at)
      values ('Antigua','https://example.test','historica@example.test','pending',now()-interval '6 days');
  `);
  const rowsBefore = await value("select jsonb_build_array((select to_jsonb(e) from public.events e),(select to_jsonb(s) from public.event_submissions s)) value");
  assert.equal(await value("select count(*)::int value from information_schema.columns where table_schema='public' and table_name='events'"), 43);
  assert.equal(await value("select count(*)::int value from information_schema.columns where table_schema='public' and table_name='event_submissions'"), 19);
  const preflight = await db.exec(await readFile("database/checks/submission-notifications-preflight.sql", "utf8"));
  const preflightGates = preflight.find((entry) => entry.rows.some((row) => "queue_rpcs_absent" in row))?.rows[0];
  assert.ok(preflightGates);
  assert.equal(preflightGates.queue_rpcs_absent, true);
  assert.equal(preflightGates.service_role_source_access, true);
  await db.exec(await readFile(migration, "utf8"));
  const postflight = await db.exec(await readFile("database/checks/submission-notifications-postflight.sql", "utf8"));
  const postflightGates = postflight.find((entry) => entry.rows.some((row) => "expected_rpcs" in row))?.rows[0];
  assert.deepEqual(postflightGates, { expected_rpcs: true, all_invoker: true, service_role_only: true });
  assert.ok(postflight.some((entry) => entry.rows.some((row) => row.publication_unique_by_event_recipient === true)));
  const emptyQueues = postflight.find((entry) => entry.rows.some((row) => "job_count" in row))?.rows[0];
  assert.deepEqual(emptyQueues, { intake_count: 0, job_count: 0, links_count: 0, attempt_count: 0, heartbeat_count: 0 });
  assert.deepEqual(await value("select jsonb_build_array((select to_jsonb(e) from public.events e),(select to_jsonb(s) from public.event_submissions s)) value"), rowsBefore);
  assert.equal(await value("select state value from public.newsletter_test_sentinel"), "untouched");
  const receive = (key = "a", email = "organizador@example.test", client = "b", recipient = "c", eventKey = key, limit = 5, description = "Original") =>
    value<{ result: string; id: string }>("select public.submission_mail_receive($1,$2,$3,$4,$5,$6) value", [
      { event_name: "Trackday de prueba", source_url: "https://example.test", contact_email: email, start_date: "2027-01-10", status: "imported", description },
      key.repeat(64), eventKey.repeat(64), client.repeat(64), recipient.repeat(64), limit,
    ]);
  const claim = (id: string | null, canary: string | null = null, reminders = false) => value<{ id: string; lease: string; attempts: number; kind: string } | null>(
    "select public.submission_mail_claim($1::uuid,$2,$3) value", [id, canary, reminders],
  );
  const reconcile = (id: string, eventId = draft.id, input: object | null = draft) =>
    value<{ id: string; slug: string }>("select public.submission_mail_reconcile($1::uuid,$2,$3) value", [id, eventId, input]);
  const finish = (job: { id: string; lease: string }, result: string, error: string | null, providerId: string | null = null) =>
    value<boolean>("select public.submission_mail_finish($1,$2,$3,$4,$5,15) value", [job.id, job.lease, result, error, providerId]);

  assert.equal(await value<number>("select count(*)::int value from submission_mail.jobs"), 0, "activation must not backfill");
  for (const role of ["anon", "authenticated"]) {
    await db.exec("set role " + role);
    await assert.rejects(() => value("select public.submission_mail_dashboard() value"), /permission denied/);
    await assert.rejects(() => value("select count(*) value from submission_mail.jobs"), /permission denied/);
    await assert.rejects(() => value("select public.submission_mail_maintain() value"), /permission denied/);
    await assert.rejects(() => value("select public.submission_mail_claim() value"), /permission denied/);
    await db.exec("reset role");
  }
  await db.exec("set role service_role");

  const receipts = await Promise.all([receive(), receive(), receive()]);
  const created = receipts.find((receipt) => receipt.result === "created");
  assert.ok(created);
  assert.equal(receipts.filter((receipt) => receipt.result === "duplicate").length, 2);
  assert.equal(await value("select status value from public.event_submissions where id=$1", [created.id]), "pending");
  assert.equal(await value("select count(*)::int value from submission_mail.jobs"), 2);
  await assert.rejects(() => receive("d", "attacker@example.test,bystander@example.test"), /invalid submission/);
  assert.equal(await value("select count(*)::int value from submission_mail.intake"), 1);
  await db.exec("select public.submission_mail_remind()");
  assert.equal(await value("select count(*)::int value from submission_mail.jobs where kind='admin_reminder'"), 0, "no historical reminder");
  await assert.rejects(() => claim(null, "organizador@example.test"), /missing canary submission/);
  assert.equal(await claim(created.id, "otro@example.test"), null);

  const claims = await Promise.all([claim(created.id), claim(created.id), claim(created.id)]);
  const first = claims.find(Boolean);
  assert.ok(first);
  assert.equal(first.kind, "admin_received");
  assert.equal(first.attempts, 0);
  assert.equal(claims.filter(Boolean).length, 1);
  const frozen = { subject: "original" };
  const prepare = (job: { id: string; lease: string }, payload: object, canary: string | null = null) =>
    value("select public.submission_mail_prepare($1,$2,$3,$4) value", [job.id, job.lease, payload, canary]);
  assert.deepEqual(await prepare(first, frozen), frozen);
  assert.equal(await finish(first, "uncertain", "provider_timeout"), true);
  await db.query("update submission_mail.jobs set due_at=now()-interval '1 minute' where id=$1", [first.id]);
  const again = await claim(created.id);
  assert.ok(again);
  assert.equal(again.id, first.id);
  assert.equal(again.attempts, 1);
  assert.notEqual(again.lease, first.lease);
  assert.equal(await finish(first, "accepted", null, "aaaa0000-0000-4000-8000-000000000001"), false);
  assert.deepEqual(await prepare(again, { subject: "copy changed" }), frozen);
  const message = "aaaa0000-0000-4000-8000-000000000001";
  assert.equal(await finish(again, "accepted", null, message), true);
  assert.equal(await value("select state value from submission_mail.jobs where id=$1", [first.id]), "accepted");
  assert.equal(await value("select wire_payload value from submission_mail.jobs where id=$1", [first.id]), null);
  const delivered = (type: string, date: string) => value(
    "select public.submission_mail_delivery($1,$2,$3) value", [message,type,date],
  );
  assert.equal(await delivered("delivered", "2026-12-04T10:10:00Z"), true);
  assert.equal(await delivered("complained", "2026-12-04T10:09:00Z"), true);
  assert.equal(await delivered("delivered", "2026-12-04T10:30:00Z"), true);
  assert.equal(await delivered("bounced", "2026-12-04T10:31:00Z"), true);
  assert.equal(await delivered("complained", "2026-12-04T10:09:00Z"), true);
  assert.equal(await value("select state value from submission_mail.jobs where id=$1", [first.id]), "delivery_failed");
  assert.equal(await value("select delivery_type value from submission_mail.jobs where id=$1", [first.id]), "complained");

  const receiptJob = await claim(created.id);
  assert.equal(receiptJob?.kind, "organizer_received");
  assert.ok(receiptJob);
  await prepare(receiptJob, frozen);
  assert.equal(await finish(receiptJob, "permanent", "provider_401"), true);
  assert.equal(await value("select public.submission_mail_retry($1,$2) value", [receiptJob.id, created.id]), true);
  assert.equal(await value("select public.submission_mail_retry($1,$2) value", [receiptJob.id, created.id]), false);

  const reconciled = await Promise.all([reconcile(created.id), reconcile(created.id)]);
  assert.deepEqual(reconciled.map((row) => row.id), [draft.id,draft.id]);
  assert.equal(await value("select status value from public.event_submissions where id=$1",[created.id]), "imported");
  assert.equal(await value("select count(*)::int value from submission_mail.jobs where kind='organizer_published'"), 1);
  assert.equal(await value("select vehicle_type value from public.events where id=$1",[draft.id]), "coche");

  const second = await receive("d", "organizador@example.test", "b", "c", "a", 5, "Horario y cartel corregidos");
  assert.equal(second.result, "created");
  assert.equal(await value("select description value from public.event_submissions where id=$1",[second.id]), "Horario y cartel corregidos");
  assert.equal(await value("select count(*)::int value from submission_mail.jobs where submission_id=$1",[second.id]), 1);
  await assert.rejects(() => reconcile(second.id, "draft-incomplete", { id: "draft-incomplete", slug: "sin-titulo", visible: true }));
  assert.equal(await value("select status value from public.event_submissions where id=$1", [second.id]), "pending");
  assert.equal(await value("select count(*)::int value from public.events"), 2);
  const other = await receive("e", "otro@example.test", "b", "7");
  await Promise.all([reconcile(second.id, draft.id, null), reconcile(other.id, draft.id, null)]);
  assert.equal(await value("select status value from public.event_submissions where id=$1",[second.id]), "imported");
  assert.equal(await value("select count(*)::int value from submission_mail.publications where event_id=$1",[draft.id]), 3);
  assert.equal(await value("select count(*)::int value from submission_mail.jobs where kind='organizer_published'"), 2);

  const rejected = await receive("5", "rechazada@example.test", "a", "5");
  await db.query("update public.event_submissions set status='rejected' where id=$1", [rejected.id]);
  assert.equal(await claim(rejected.id), null);
  await assert.rejects(() => reconcile(rejected.id, draft.id, null), /invalid submission state/);
  assert.equal(await value("select count(*)::int value from submission_mail.jobs where state='cancelled'"), 2);
  const dash = await value<{ jobs: object[] }>("select public.submission_mail_dashboard() value");
  assert.ok(dash.jobs.length >= 5);
  assert.doesNotMatch(JSON.stringify(dash), /@example\.test|provider_id|wire_payload|recipient_digest/);

  await db.query("insert into public.events (id,slug,title,start_date) values ('ops-event','ops-event','Ops test','2027-01-10')");
  const ops = await receive("f", "ops@example.test", "b", "8");
  assert.equal((await reconcile(ops.id, "ops-event", null)).slug, "ops-event");
  assert.equal((await reconcile(ops.id, "ops-event", null)).slug, "ops-event");
  assert.equal(await value("select count(*)::int value from submission_mail.jobs where kind='organizer_published'"), 3);

  const old = await receive("9", "espera@example.test", "b", "0");
  await db.query("update public.event_submissions set created_at=now()-interval '6 days' where id=$1", [old.id]);
  await db.exec("select public.submission_mail_remind(); select public.submission_mail_remind()");
  assert.equal(await value("select count(*)::int value from submission_mail.jobs where kind='admin_reminder' and submission_id=$1", [old.id]), 1);
  assert.equal(await claim(old.id, "espera@example.test", true).then((row) => row?.kind), "admin_received");
  await db.exec("update submission_mail.jobs set lease_until=now()-interval '1 second' where state='processing'");
  await db.query("update submission_mail.jobs set due_at=now()+interval '1 day' where submission_id=$1 and kind<>'admin_reminder'", [old.id]);
  assert.equal(await claim(old.id), null, "paused reminders cannot be consumed");
  assert.equal(await claim(old.id, null, true).then((row) => row?.kind), "admin_reminder");
  await db.exec("update submission_mail.jobs set lease_until=now()-interval '1 second' where state='processing'");

  await db.query("update submission_mail.jobs set due_at=now()+interval '1 day' where submission_id=$1 and kind<>'organizer_published'", [ops.id]);
  const defer = (job: { id: string; lease: string }) =>
    value("select public.submission_mail_defer($1,$2,'public_page_pending') value", [job.id, job.lease]);
  for (let run = 0; run < 6; run++) {
    const publication = await claim(ops.id);
    assert.ok(publication);
    assert.equal(publication.kind, "organizer_published");
    assert.equal(publication.attempts, 0);
    assert.equal(await defer(publication), true);
    await db.query("update submission_mail.jobs set due_at=now() where id=$1", [publication.id]);
  }
  const publication = await claim(ops.id);
  assert.ok(publication);
  assert.equal(await value("select public_checks value from submission_mail.jobs where id=$1", [publication.id]), 6);
  assert.equal(await value("select count(*)::int value from submission_mail.attempts where job_id=$1", [publication.id]), 0);
  await db.query("update submission_mail.jobs set first_public_check_at=now()-interval '25 hours' where id=$1", [publication.id]);
  assert.equal(await defer(publication), true);
  assert.equal(await value("select state value from submission_mail.jobs where id=$1", [publication.id]), "attention");
  assert.equal(await value("select public.submission_mail_retry($1,$2) value", [publication.id, ops.id]), true);
  const afterPublicCheck = await claim(ops.id);
  assert.ok(afterPublicCheck);
  await prepare(afterPublicCheck, frozen);
  assert.equal(await finish(afterPublicCheck, "accepted", null, "aaaa0000-0000-4000-8000-000000000003"), true);

  // Admission and provider budgets are independent.
  const bulk = [];
  for (const key of ["0","1","2","3","4"]) bulk.push(await receive(key, "club@example.test", "f", "f"));
  assert.equal(bulk.every((row) => row.result === "created"), true);
  assert.equal((await receive("6", "club@example.test", "d", "f")).result, "limited");
  assert.equal(await value("select count(*)::int value from submission_mail.jobs where submission_id=any($1::uuid[]) and kind='organizer_received'", [bulk.map((row) => row.id)]), 2);
  const budgetBlocked = await claim(bulk[0].id);
  assert.ok(budgetBlocked);
  assert.equal(await prepare(budgetBlocked, frozen), null);
  assert.equal(await value("select attempts value from submission_mail.jobs where id=$1", [budgetBlocked.id]), 0);
  await db.exec("update submission_mail.attempts set started_at=now()-interval '2 minutes'");
  const canary = await claim(bulk[1].id, "club@example.test");
  assert.ok(canary);
  assert.equal(await prepare(canary, { to: ["otro@example.test"] }, "club@example.test"), null, "canary cannot send to a mismatched inbox");
  assert.equal(await value("select attempts value from submission_mail.jobs where id=$1", [canary.id]), 0);

  // Keep the 23 h wire limit even with paused sending.
  await db.query("update submission_mail.jobs set first_send_at=now()-interval '24 hours',wire_payload=$2 where id=$1",
    [receiptJob.id, frozen]);
  await db.exec("select public.submission_mail_maintain()");
  assert.equal(await value("select wire_payload value from submission_mail.jobs where id=$1",[receiptJob.id]), null);
  assert.ok(await value("select last_run value from submission_mail.heartbeat"));
});
