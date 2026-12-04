import { NEWSLETTER_CAPACITY_V3 } from "../../lib/newsletter/capacity-policy.mjs";

export const edition = 99;
export const date = "2099-12-03";
export const key = "agenda_motor_2099_12_03";
export const campaignId = "11111111-1111-4111-8111-111111111111";
export const identity = { editionKey: key, subject: "Fixture: edición no operativa",
  htmlSha256: "a".repeat(64), textSha256: "b".repeat(64), contentManifestDigest: "c".repeat(64) };
export const meta = { edition, date, identity, subject: identity.subject, campaignKey: key, capacityPolicy: NEWSLETTER_CAPACITY_V3,
  assets: [{ file: "fixture.webp", bytes: 42, sha256: "d".repeat(64) }], urls: ["https://example.test/"],
  testRecipient: "rubensanchezrobotica@gmail.com", testConfirm: "test fixture", testArm: "test armed",
  campaignConfirm: "fixture", campaignArm: "fixture-live", headerOpaque: true };
export const args = { edition, date };
export const liveFixtureEnv = {
  NEWSLETTER_MODE: "live", NEWSLETTER_MAIL_TRANSPORT: "resend", NEWSLETTER_PUBLIC_LAUNCH_ENABLED: "public-newsletter-live",
  NEWSLETTER_EDITION_99_CAMPAIGN_ARMED: meta.campaignArm,
};
export const approval = (action, n = 2_000, id = campaignId) => action === "prepare"
  ? `PREPARE:${key}:${identity.contentManifestDigest}` : `SEND:${key}:${id}:${n}`;
export const render = (variant, unsubscribe) => ({ html: `<a href="${unsubscribe}">${variant}</a>`, text: `${variant} ${unsubscribe}` });

export function summary(count) {
  const madridCount = Math.floor(count / 10);
  return { campaignId: null, campaignStatus: "not_created", audienceFrozenAt: null, eligibleCount: count,
    nationalCount: count - madridCount, madridCount, preparedCount: 0, sendingCount: 0, acceptedCount: 0,
    failedCount: 0, unknownCount: 0, retryableCount: 0, duplicateCount: 0, invalidCount: 0, excludedCount: 0,
    capacityPolicy: NEWSLETTER_CAPACITY_V3 };
}
export function prepared(count) {
  const s = summary(count);
  return { campaignId, campaignStatus: "prepared", audienceFrozenAt: "2099-12-03T11:00:00Z",
    deliveryCount: count, preparedCount: count, sendingCount: 0, acceptedCount: 0, failedCount: 0, unknownCount: 0,
    nationalCount: s.nationalCount, madridCount: s.madridCount, duplicateSubscriberCount: 0,
    duplicateEmailCount: 0, invalidVariantCount: 0, capacityPolicy: NEWSLETTER_CAPACITY_V3 };
}
export const usage = {
  object: "usage", emails: { daily: { used: 0, limit: null }, monthly: { used: 1_000, limit: 6_000 } },
  rate_limit: { limit: 10, duration: "1000ms" },
};
