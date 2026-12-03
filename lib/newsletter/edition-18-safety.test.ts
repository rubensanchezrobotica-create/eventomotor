import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

import {
  NEWSLETTER_EDITION_18_REPLY_TO,
  NEWSLETTER_EDITION_18_SENDER,
  type NewsletterEdition18Source,
} from "./edition-18-content";
import {
  NEWSLETTER_EDITION_18_TEST_ARMED_VALUE,
  NEWSLETTER_EDITION_18_TEST_CONFIRM_PHRASE,
  NEWSLETTER_EDITION_18_TEST_RECIPIENT,
  executeNewsletterEdition18TestSend,
} from "./edition-18-test-send";
import {
  NEWSLETTER_EDITION_18_CAMPAIGN_ARMED_VALUE,
  NEWSLETTER_EDITION_18_CAMPAIGN_CONFIRM_PHRASE,
  executeNewsletterEdition18Campaign,
  parseNewsletterEdition18CampaignArguments,
  type NewsletterEdition18CampaignRepository,
} from "./edition-18-campaign";

const source: NewsletterEdition18Source = { assetManifest: "[]", assets: {} };
const dummyKey = "re_mock_not_a_real_key_123456789";

test("Ed18 test sender rejects wrong recipient, mode and confirmation before provider access", async () => {
  let calls = 0;
  const base = {
    source,
    sender: NEWSLETTER_EDITION_18_SENDER,
    replyTo: NEWSLETTER_EDITION_18_REPLY_TO,
    clientFactory: () => { calls++; throw new Error("provider must not be constructed"); },
    environment: {
      armed: NEWSLETTER_EDITION_18_TEST_ARMED_VALUE,
      apiKey: dummyKey,
      mailTransport: "resend",
      newsletterMode: "test",
      recipientAllowlist: NEWSLETTER_EDITION_18_TEST_RECIPIENT,
    },
    request: {
      send: true,
      to: NEWSLETTER_EDITION_18_TEST_RECIPIENT,
      confirmTo: NEWSLETTER_EDITION_18_TEST_RECIPIENT,
      confirmPhrase: NEWSLETTER_EDITION_18_TEST_CONFIRM_PHRASE,
      variant: "madrid",
    },
  };
  await assert.rejects(executeNewsletterEdition18TestSend({
    ...base, request: { ...base.request, to: "someone@example.com" },
  }), /recipient_not_allowed/);
  await assert.rejects(executeNewsletterEdition18TestSend({
    ...base, environment: { ...base.environment, newsletterMode: "live" },
  }), /mode_not_test/);
  await assert.rejects(executeNewsletterEdition18TestSend({
    ...base, request: { ...base.request, confirmPhrase: "SEND-EDITION-15-TEST" },
  }), /confirmation_phrase_invalid/);
  await assert.rejects(executeNewsletterEdition18TestSend(base), /edition_not_sealed/);
  assert.equal(calls, 0);
});

test("Ed18 campaign refuses invalid source before preview, prepare or send", async () => {
  let repositoryCalls = 0;
  const unavailable = async (): Promise<never> => {
    repositoryCalls++;
    throw new Error("repository must not be touched");
  };
  const repository = {
    previewCampaign: unavailable,
    prepareCampaign: unavailable,
    auditFrozenCampaign: unavailable,
    claimDelivery: unavailable,
    recordAccepted: unavailable,
    recordFailed: unavailable,
    recordUnknown: unavailable,
  } satisfies NewsletterEdition18CampaignRepository;
  for (const argv of [
    [],
    ["--prepare-only", "--confirm-edition", "agenda_motor_2026_12_03", "--confirm-phrase", NEWSLETTER_EDITION_18_CAMPAIGN_CONFIRM_PHRASE],
    ["--send-prepared", "--confirm-edition", "agenda_motor_2026_12_03", "--confirm-phrase", NEWSLETTER_EDITION_18_CAMPAIGN_CONFIRM_PHRASE],
  ]) {
    await assert.rejects(executeNewsletterEdition18Campaign({
      request: parseNewsletterEdition18CampaignArguments(argv),
      environment: {
        armed: NEWSLETTER_EDITION_18_CAMPAIGN_ARMED_VALUE,
        mailTransport: "resend",
        newsletterMode: "live",
        publicLaunchEnabled: "public-newsletter-live",
        apiKey: dummyKey,
      },
      source,
      repository,
      sender: NEWSLETTER_EDITION_18_SENDER,
      replyTo: NEWSLETTER_EDITION_18_REPLY_TO,
      clientFactory: () => { throw new Error("provider must not be constructed"); },
    }), /edition_not_sealed/);
  }
  assert.equal(repositoryCalls, 0);
});

test("Ed18 operational modules have no previous-edition identity, confirmation or diagnostic residue", () => {
  for (const name of ["content", "source.server", "campaign", "campaign.server", "campaign-repository.server", "snapshot-audit", "test-send", "test-send.server"]) {
    const body = readFileSync(`lib/newsletter/edition-18-${name}.ts`, "utf8");
    assert.doesNotMatch(body, /NEWSLETTER_EDITION_(?:16|17)\b|edition-(?:16|17)|edition_(?:16|17)|EDITION[-_](?:16|17)|Edition: (?:16|17)|edition (?:16|17)|2026-11-(?:19|26)|agenda_motor_2026_11_/, name);
    assert.doesNotMatch(body, /edition-18-(?:candidate|test-fixture)/, name);
  }
});
