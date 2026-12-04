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
  await db.exec("grant usage on schema public to service_role; grant select, insert, update on public.events, public.event_submissions to service_role");
  await db.exec("insert into public.event_submissions (event_name,source_url,contact_email,status) values ('Antigua','https://example.test','historica@example.test','imported')");
  await db.exec(await readFile(migration, "utf8"));
  const value = async <T>(query: string, values: unknown[] = []) => (await db.query<{ value: T }>(query, values)).rows[0].value;
  const receive = (key = "a", email = "organizador@example.test", client = "b", recipient = "c") =>
    value<{ result: string; id: string }>("select public.submission_mail_receive($1,$2,$3,$4) value", [
      { event_name: "Trackday de prueba", source_url: "https://example.test", contact_email: email, start_date: "2027-01-10", status: "imported" },
      key.repeat(64), client.repeat(64), recipient.repeat(64),
    ]);
  const claim = (id: string) => value<{ id: string; lease: string; attempt: number; kind: string } | null>(
    "select public.submission_mail_claim($1::uuid) value", [id],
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

  const claims = await Promise.all([claim(created.id), claim(created.id), claim(created.id)]);
  const first = claims.find(Boolean);
  assert.ok(first);
  assert.equal(first.kind, "admin_received");
  assert.equal(claims.filter(Boolean).length, 1);
  const frozen = { subject: "original" };
  const prepare = (job: { id: string; lease: string }, payload: object) =>
    value("select public.submission_mail_prepare($1,$2,$3) value", [job.id, job.lease, payload]);
  assert.deepEqual(await prepare(first, frozen), frozen);
  assert.equal(await finish(first, "uncertain", "provider_timeout"), true);
  await db.query("update submission_mail.jobs set due_at=now()-interval '1 minute' where id=$1", [first.id]);
  const again = await claim(created.id);
  assert.ok(again);
  assert.equal(again.id, first.id);
  assert.equal(again.attempt, 2);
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
  assert.equal(await delivered("complained", "2026-12-04T10:20:00Z"), true);
  assert.equal(await delivered("delivered", "2026-12-04T10:30:00Z"), true);
  assert.equal(await value("select state value from submission_mail.jobs where id=$1", [first.id]), "delivery_failed");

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

  const second = await receive("d");
  assert.equal(second.result, "created");
  assert.equal((await receive("e")).result, "limited");
  await assert.rejects(() => reconcile(second.id, "draft-incomplete", { id: "draft-incomplete", slug: "sin-titulo", visible: true }));
  assert.equal(await value("select status value from public.event_submissions where id=$1", [second.id]), "pending");
  assert.equal(await value("select count(*)::int value from public.events"), 1);
  await assert.rejects(() => reconcile(second.id, draft.id, null), /duplicate key/);
  assert.equal(await value("select status value from public.event_submissions where id=$1", [second.id]), "pending");

  await db.query("update public.event_submissions set status='rejected' where id=$1", [second.id]);
  assert.equal(await claim(second.id), null);
  await assert.rejects(() => reconcile(second.id, draft.id, null), /invalid submission state/);
  assert.equal(await value("select count(*)::int value from submission_mail.jobs where state='cancelled'"), 2);
  const dash = await value<{ jobs: object[] }>("select public.submission_mail_dashboard() value");
  assert.ok(dash.jobs.length >= 5);
  assert.doesNotMatch(JSON.stringify(dash), /@example\.test|provider_id|wire_payload/);

  await db.query("insert into public.events (id,slug,title,start_date) values ('ops-event','ops-event','Ops test','2027-01-10')");
  const ops = await receive("f", "ops@example.test", "b", "8");
  assert.equal((await reconcile(ops.id, "ops-event", null)).slug, "ops-event");
  assert.equal((await reconcile(ops.id, "ops-event", null)).slug, "ops-event");
  assert.equal(await value("select count(*)::int value from submission_mail.jobs where kind='organizer_published'"), 2);

  const old = await receive("9", "espera@example.test", "b", "0");
  await db.query("update public.event_submissions set created_at=now()-interval '6 days' where id=$1", [old.id]);
  await db.exec("select public.submission_mail_remind(); select public.submission_mail_remind()");
  assert.equal(await value("select count(*)::int value from submission_mail.jobs where kind='admin_reminder' and submission_id=$1", [old.id]), 1);
});
