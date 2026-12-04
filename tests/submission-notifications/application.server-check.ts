import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { Webhook } from "svix";
import { POST as submitDelivery } from "../../app/api/webhooks/submission-notifications/route";
import { buildSubmissionMail } from "../../lib/submission-notifications/templates";
import { sendSubmissionMail } from "../../lib/submission-notifications/delivery.server";
import {
  legacySubmissionMailEnabled, processSubmissionMail, publishedEventIsReadable, submissionIntakeKeys,
  submissionMailSettings, submissionRecipientLimit, submissionWebhookSettings,
} from "../../lib/submission-notifications/service.server";
import type { NotificationJob } from "../../lib/submission-notifications/model";

const id = "3a46072f-f1d8-4ceb-bc02-055876dc7d39";
const job: NotificationJob = {
  id, kind: "admin_received", attempts: 0, lease: id, submission_id: id, contact_email: "solicitante@example.test",
  name: "Rally de prueba <img src=x>\r\nBcc: extra@example.test", starts: "2027-01-10", ends: null,
  city: "Madrid", province: "Madrid", venue: "Circuito de prueba", discipline: "Rally", organizer: "Club de prueba",
  source: 'https://example.test/<script>', poster: "https://example.test/cartel.jpg",
  event_slug: "rally-de-prueba", event_title: "Rally de prueba", event_start: "2027-01-10", event_end: "2027-01-11",
  event_city: "Madrid", event_province: "Madrid",
};
const sender = { from: "transaccional@example.test", admin: "operaciones@example.test", replyTo: "equipo@example.test" };
const mail = buildSubmissionMail(job, sender);
assert.ok(mail);

test("aviso admin autenticado, datos mínimos y contenido escapado", () => {
  assert.deepEqual(mail.to, [sender.admin]);
  assert.ok(mail.html.includes("/admin/event-submissions?submission=" + id));
  assert.doesNotMatch(mail.html, /<img src=x>|<script>/);
  assert.doesNotMatch(mail.subject, /[\r\n]/);
  assert.doesNotMatch(mail.text, /solicitante@example\.test/);
});

test("acuse condicional y confirmación con canonical, sin suscripción", () => {
  const received = buildSubmissionMail({ ...job, kind: "organizer_received" }, sender);
  assert.match(received!.text, /Si la publicamos/);
  assert.match(received!.html, /Hemos recibido/);
  assert.doesNotMatch(received!.html, /\/admin\/|cartel\.jpg|newsletter|suscripci/i);
  const published = buildSubmissionMail({ ...job, kind: "organizer_published" }, sender);
  assert.match(published!.html, /https:\/\/www\.eventomotor\.com\/evento\/rally-de-prueba/);
  assert.match(published!.text, /10\/01\/2027 – 11\/01\/2027/);
  assert.equal(buildSubmissionMail({ ...job, kind: "organizer_published", event_slug: "/../admin" }, sender), null);
  assert.equal(buildSubmissionMail({ ...job, kind: "organizer_received", contact_email: "a@example.test,b@example.test" }, sender), null);
});

test("el proveedor devuelve aceptación, timeout, fallo y 429 sin datos sensibles", async () => {
  const probe = async (_url: string | URL | Request, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    assert.equal(headers.get("Idempotency-Key"), "eventomotor-submission/" + id);
    assert.deepEqual(JSON.parse(String(init?.body)).to, [sender.admin]);
    return Response.json({ id });
  };
  assert.deepEqual(await sendSubmissionMail("fake", id, mail, probe), { result: "accepted", providerId: id });
  assert.equal((await sendSubmissionMail("fake", id, mail, async () => new Response(null, { status: 503 }))).result, "uncertain");
  assert.equal((await sendSubmissionMail("fake", id, mail, async () => new Response(null, { status: 401 }))).result, "permanent");
  assert.deepEqual(await sendSubmissionMail("fake", id, mail, async () => new Response(null, { status: 429, headers: { "Retry-After": "90" } })), {
    result: "retry", code: "provider_rate_limit", delaySeconds: 90,
  });
  const slow: typeof fetch = async (_url, init) => new Promise((_resolve, reject) => {
    init?.signal?.addEventListener("abort", () => reject(init.signal?.reason), { once: true });
    setTimeout(() => reject(new Error("signal did not abort")), 50).unref();
  });
  assert.deepEqual(await sendSubmissionMail("fake", id, mail, slow, 3), { result: "uncertain", code: "provider_timeout" });
});

test("exige un único canonical y los datos del Event antes de confirmar la publicación", async () => {
  const url = "https://www.eventomotor.com/evento/rally-de-prueba";
  const expected = { title: "Rally de prueba", start: "2027-01-10", end: "2027-01-11" };
  const schema = { "@type": "Event", url, name: expected.title, startDate: expected.start, endDate: expected.end };
  const script = (data: object) => `<script type='application/ld+json'>${JSON.stringify(data)}</script>`;
  const link = `<link href='${url}' media=all rel=canonical>`;
  const ssr = (html: string) => async () => new Response(html, {
    headers: { "content-type": "text/html; charset=utf-8" },
  });
  assert.equal(await publishedEventIsReadable(url, expected, ssr(link + script(schema))), true);
  for (const html of [
    link, link + link + script(schema), link.replace(url, url + "-duplicado") + script(schema),
    link + script({ ...schema, name: "Otro evento" }), link + script({ ...schema, startDate: "2026-01-10" }),
    link + script({ ...schema, eventStatus: "https://schema.org/EventCancelled" }),
    link + script({ ...schema, url: url + "-duplicado" }), link + "<script type='application/ld+json'>{</script>",
  ]) assert.equal(await publishedEventIsReadable(url, expected, ssr(html)), false);
  assert.equal(await publishedEventIsReadable(url, expected, async () => new Response(null, { status: 404 })), false);
  assert.equal(await publishedEventIsReadable(url, expected, async () => { throw new DOMException("timeout", "TimeoutError"); }), false);
});

test("claves de admisión estables, separadas y sin correo en claro", () => {
  const payload = { event_name: "Rally de Prueba", contact_email: "solicitante@example.test", source_url: "https://example.test" };
  const auth = submissionIntakeKeys(payload, "127.0.0.1", "fixture-secret-only");
  const otherClient = submissionIntakeKeys({ ...payload, event_name: "rally de prueba" }, "::1", "fixture-secret-only");
  assert.equal(auth.p_fingerprint, otherClient.p_fingerprint);
  assert.equal(auth.p_recipient_key, otherClient.p_recipient_key);
  assert.notEqual(auth.p_client_key, otherClient.p_client_key);
  assert.doesNotMatch(JSON.stringify(auth), /@|127\.0\.0\.1/);
  for (const delta of [
    { poster_url: "https://example.test/cartel.jpg" }, { description: "Programa\n10:00 — Salida" },
    { end_date: "2027-01-11" }, { venue: "Ruta norte" }, { ticket_url: "https://example.test/inscripcion" },
  ]) {
    const changed = submissionIntakeKeys({ ...payload, ...delta }, "127.0.0.1", "fixture-secret-only");
    assert.notEqual(auth.p_fingerprint, changed.p_fingerprint);
    assert.equal(auth.p_event_key, changed.p_event_key);
  }
  assert.equal(submissionRecipientLimit("8"), 8);
  assert.equal(submissionRecipientLimit("32"), 5);
});

test("sin credenciales transaccionales y en Preview no se activa Resend", () => {
  assert.equal(submissionMailSettings(), null);
});

const envFixture = {
  VERCEL_ENV: "production",
  EVENT_SUBMISSION_INTAKE_ENABLED: "true",
  EVENT_SUBMISSION_MAIL_TRANSPORT: "canary",
  EVENT_SUBMISSION_WORKER_PAUSED: "false",
  EVENT_SUBMISSION_REMINDERS_ENABLED: "true",
  EVENT_SUBMISSION_LEGACY_SMTP_ENABLED: "true",
  EVENT_SUBMISSION_MAIL_FROM: "transaccional@example.test",
  EVENT_SUBMISSION_MAIL_ADMIN: "operaciones@example.test",
  EVENT_SUBMISSION_MAIL_CANARY_TO: "operaciones@example.test",
  EVENT_SUBMISSION_MAIL_CANARY_SUBMISSION_ID: id,
  EVENT_SUBMISSION_RESEND_API_KEY: "re_fixture_key_never_used_for_sending",
  EVENT_SUBMISSION_RESEND_WEBHOOK_SECRET: "whsec_" + Buffer.alloc(32, 7).toString("base64"),
  NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:55335",
  SUPABASE_SERVICE_ROLE_KEY: "fixture-db-credential",
};

function installTestEnv(t: TestContext) {
  const old = Object.fromEntries(Object.keys(envFixture).map((key) => [key, process.env[key]]));
  Object.assign(process.env, envFixture);
  t.after(() => {
    for (const [key, value] of Object.entries(old)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
}

test("desacopla admisión, pausa, SMTP y recepción de entregas", async (t) => {
  installTestEnv(t);
  const calls = t.mock.method(globalThis, "fetch", async (input: unknown, init?: RequestInit) => {
    assert.match(String(input), /^http:\/\/127\.0\.0\.1:55335\/rest\/v1\/rpc\/submission_mail_(maintain|claim)$/);
    if (String(input).endsWith("_claim")) {
      assert.deepEqual(JSON.parse(String(init?.body)), {
        p_submission_id: id, p_canary_contact: "operaciones@example.test", p_reminders: false,
      });
    }
    return Response.json(null);
  });
  assert.equal(legacySubmissionMailEnabled(), false);
  assert.equal(submissionMailSettings()?.canaryId, id);
  assert.deepEqual(await processSubmissionMail({ limit: 3 }), { processed: 0, state: "canary" });
  assert.equal(calls.mock.callCount(), 2);
  assert.deepEqual(await processSubmissionMail({ limit: 3, submissionId: "otro-id" }), { processed: 0, state: "canary" });
  assert.equal(calls.mock.callCount(), 2);
  process.env.EVENT_SUBMISSION_WORKER_PAUSED = "true";
  assert.deepEqual(await processSubmissionMail({ limit: 3 }), { processed: 0, state: "paused" });
  assert.equal(calls.mock.callCount(), 3); // Housekeeping and heartbeat only.
  assert.ok(submissionWebhookSettings());
  process.env.EVENT_SUBMISSION_WORKER_PAUSED = "false";
  process.env.EVENT_SUBMISSION_MAIL_CANARY_SUBMISSION_ID = "";
  assert.equal(submissionMailSettings(), null);
  process.env.EVENT_SUBMISSION_MAIL_TRANSPORT = "resend";
  assert.equal(submissionMailSettings(), null); // Leftover allowlist fails closed.
  process.env.EVENT_SUBMISSION_MAIL_CANARY_TO = "";
  assert.ok(submissionMailSettings());
  process.env.EVENT_SUBMISSION_INTAKE_ENABLED = "false";
  assert.equal(submissionMailSettings(), null);
  assert.equal(legacySubmissionMailEnabled(), true);
  process.env.EVENT_SUBMISSION_LEGACY_SMTP_ENABLED = "false";
  assert.equal(legacySubmissionMailEnabled(), false);
  process.env.VERCEL_ENV = "preview";
  assert.equal(submissionWebhookSettings(), null);
});

test("el webhook verifica firma y remitente y solo registra la entrega transaccional", async (t) => {
  installTestEnv(t);
  process.env.EVENT_SUBMISSION_WORKER_PAUSED = "true";
  const called = t.mock.method(globalThis, "fetch", async (input: unknown, init?: RequestInit) => {
    assert.equal(String(input), "http://127.0.0.1:55335/rest/v1/rpc/submission_mail_delivery");
    assert.equal(JSON.parse(String(init?.body)).p_type, "delivered");
    return Response.json(true);
  });
  const verifier = new Webhook(envFixture.EVENT_SUBMISSION_RESEND_WEBHOOK_SECRET);
  const now = new Date();
  const makeRequest = (from: string, signed: boolean) => {
    const body = JSON.stringify({ type: "email.delivered", created_at: now.toISOString(), data: { email_id: id, from } });
    return new Request("http://fixture.test/api/webhooks/submission-notifications", {
      method: "POST", body,
      headers: {
        "svix-id": "evt_test",
        "svix-timestamp": String(Math.floor(now.getTime() / 1000)),
        "svix-signature": signed ? verifier.sign("evt_test", now, body) : "invalid",
      },
    });
  };
  assert.equal((await submitDelivery(makeRequest("EventoMotor <transaccional@example.test>", false))).status, 400);
  assert.equal((await submitDelivery(makeRequest("news@example.test", true))).status, 204);
  assert.equal(called.mock.callCount(), 0);
  assert.equal((await submitDelivery(makeRequest("EventoMotor <transaccional@example.test>", true))).status, 204);
  assert.equal(called.mock.callCount(), 1);
});
