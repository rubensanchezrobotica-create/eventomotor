import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import test from "node:test";

import { NEWSLETTER_EDITION_18_ASSET_MANIFEST, NEWSLETTER_EDITION_18_REPLY_TO, NEWSLETTER_EDITION_18_SENDER } from "./edition-18-content";
import type { ExecuteNewsletterEdition18TestOptions, NewsletterEdition18TestEmailPayload } from "./edition-18-test-send";
import { createEdition18MockSeal } from "./edition-18-test-fixture";
const { NEWSLETTER_EDITION_18_SAFE_TEST_UNSUBSCRIBE_URL, NEWSLETTER_EDITION_18_TEST_ARMED_VALUE, NEWSLETTER_EDITION_18_TEST_CONFIRM_PHRASE, NEWSLETTER_EDITION_18_TEST_RECIPIENT, NEWSLETTER_EDITION_18_TEST_SUBJECT, executeNewsletterEdition18TestSend } = createEdition18MockSeal().testSend;

async function options(): Promise<ExecuteNewsletterEdition18TestOptions> {
  const root = resolve("docs/newsletter/ediciones/2026-12-03");
  return {
    source: {
      assetManifest: await readFile(resolve(root, "asset-manifest.json"), "utf8"),
      assets: Object.fromEntries(await Promise.all(NEWSLETTER_EDITION_18_ASSET_MANIFEST.map(async ({ file }) => [
        file, await readFile(resolve(root, "assets", file)),
      ] as const))),
    },
    sender: NEWSLETTER_EDITION_18_SENDER,
    replyTo: NEWSLETTER_EDITION_18_REPLY_TO,
    request: {
      send: true, to: NEWSLETTER_EDITION_18_TEST_RECIPIENT,
      confirmTo: NEWSLETTER_EDITION_18_TEST_RECIPIENT,
      confirmPhrase: NEWSLETTER_EDITION_18_TEST_CONFIRM_PHRASE,
      variant: "madrid",
    },
    environment: {
      armed: NEWSLETTER_EDITION_18_TEST_ARMED_VALUE,
      apiKey: "mock_resend_key_0000000000000000",
      mailTransport: "resend", newsletterMode: "test",
      recipientAllowlist: NEWSLETTER_EDITION_18_TEST_RECIPIENT,
    },
  };
}

test("Ed18 protected Madrid test sends one sealed email through a simulated provider", async () => {
  const base = await options();
  let calls = 0;
  let payload: NewsletterEdition18TestEmailPayload | undefined;
  const result = await executeNewsletterEdition18TestSend({
    ...base,
    clientFactory: () => ({ async sendEmail(input) {
      calls++;
      payload = input;
      return { status: "accepted", providerMessageId: "mock-ed17-1" };
    } }),
  });
  assert.equal(result.status, "accepted");
  assert.equal(calls, 1);
  assert.ok(payload);
  assert.deepEqual(Object.keys(payload).sort(), ["from", "html", "idempotencyKey", "replyTo", "subject", "text", "to"].sort());
  assert.deepEqual(payload.to, [NEWSLETTER_EDITION_18_TEST_RECIPIENT]);
  assert.equal(payload.subject, NEWSLETTER_EDITION_18_TEST_SUBJECT);
  assert.ok(payload.html.includes("Lo próximo cerca de ti"));
  assert.ok(payload.html.includes("Un puente para viajar sobre ruedas"));
  assert.ok(payload.html.includes(NEWSLETTER_EDITION_18_SAFE_TEST_UNSUBSCRIBE_URL.replaceAll("&", "&amp;")));
  assert.ok(!payload.html.includes("PREVIEW LOCAL"));
  assert.ok(!payload.html.includes("2026-11-12/assets/"));
  assert.ok(payload.text.includes("Darme de baja:"));
});

test("Ed18 protected test dry-run is provider-free; uncertain result is never retried", async () => {
  const base = await options();
  let calls = 0;
  const clientFactory = () => ({ async sendEmail() {
    calls++;
    return { status: "timeout" as const };
  } });
  const dry = await executeNewsletterEdition18TestSend({
    ...base, request: { ...base.request, send: false }, clientFactory,
  });
  assert.equal(dry.status, "dry_run");
  assert.equal(calls, 0);
  await assert.rejects(() => executeNewsletterEdition18TestSend({ ...base, clientFactory }), /provider_timeout_no_retry/);
  assert.equal(calls, 1);
});

test("Ed18 test exact allowlist, arming, confirmation and runtime gates precede mock provider", async () => {
  const base = await options();
  let calls = 0;
  const clientFactory = () => { calls++; throw new Error("must not construct provider"); };
  const cases: Array<ExecuteNewsletterEdition18TestOptions> = [
    { ...base, request: { ...base.request, to: "other@example.com" } },
    { ...base, request: { ...base.request, variant: "national" } },
    { ...base, request: { ...base.request, confirmTo: "other@example.com" } },
    { ...base, request: { ...base.request, confirmPhrase: "wrong" } },
    { ...base, environment: { ...base.environment, armed: undefined } },
    { ...base, environment: { ...base.environment, newsletterMode: "live" } },
    { ...base, environment: { ...base.environment, recipientAllowlist: NEWSLETTER_EDITION_18_TEST_RECIPIENT + ",other@example.com" } },
    { ...base, environment: { ...base.environment, ci: "true" } },
    { ...base, environment: { ...base.environment, vercel: "1" } },
    { ...base, environment: { ...base.environment, nodeEnv: "production" } },
  ];
  for (const input of cases) await assert.rejects(() => executeNewsletterEdition18TestSend({ ...input, clientFactory }));
  assert.equal(calls, 0);
});
