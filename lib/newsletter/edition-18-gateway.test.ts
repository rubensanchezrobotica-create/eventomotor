import assert from "node:assert/strict";
import { test } from "node:test";
import { createEdition18MockSeal } from "./edition-18-test-fixture";

const summary = { campaign_id: null, campaign_status: "not_created", audience_frozen_at: null,
  eligible_count: 2, prepared_count: 0, sending_count: 0, accepted_count: 0, failed_count: 0, unknown_count: 0,
  retryable_count: 0, national_count: 1, madrid_count: 1, excluded_count: 0, duplicate_count: 0, invalid_count: 0 };
const campaignId = "e9e90fb9-271b-4371-9756-d61299157ea1";
const audit = { campaign_id: campaignId, campaign_status: "prepared", audience_frozen_at: "2026-12-03T10:00:00Z",
  delivery_count: 2, prepared_count: 2, sending_count: 0, accepted_count: 0, failed_count: 0, unknown_count: 0,
  national_count: 1, madrid_count: 1, duplicate_subscriber_count: 0, duplicate_email_count: 0, invalid_variant_count: 0 };

test("Ed18 gateway uses exact five arguments and only Ed18-specific RPC names", async () => {
  const fixture = createEdition18MockSeal(), factory = fixture.repository();
  const calls: Array<{ name: string; args: Record<string, unknown> }> = [];
  const client = { rpc: async (name: string, args: Record<string, unknown>) => {
    calls.push({ name, args });
    return { data: [name.startsWith("audit_") ? audit : summary], error: null };
  } } as unknown as Parameters<typeof factory.createNewsletterEdition18CampaignRpcGateway>[0];
  const repository = factory.createNewsletterEdition18CampaignRepository(factory.createNewsletterEdition18CampaignRpcGateway(client));
  const identity = fixture.campaign.newsletterEdition18CampaignIdentity();
  assert.equal((await repository.previewCampaign(identity)).eligibleCount, 2);
  await repository.prepareCampaign(identity);
  assert.equal((await repository.auditFrozenCampaign(identity)).deliveryCount, 2);
  assert.deepEqual(calls.map(c => c.name), ["preview_newsletter_campaign_edition_18", "prepare_newsletter_campaign_edition_18", "audit_newsletter_campaign_edition_18"]);
  for (const call of calls) assert.deepEqual(call.args, { p_edition_key: identity.editionKey, p_subject: identity.subject,
    p_html_sha256: identity.htmlSha256, p_text_sha256: identity.textSha256, p_content_manifest_digest: identity.contentManifestDigest });
});

test("Ed18 gateway preserves shared claim and reconciliation contract, never retrying claims", async () => {
  const factory = createEdition18MockSeal().repository();
  const calls: Array<{ name: string; args: Record<string, unknown> }> = [];
  const client = { rpc: async (name: string, args: Record<string, unknown>) => {
    calls.push({ name, args });
    return { data: name === "claim_newsletter_campaign_delivery_v2" ? [] : [{ outcome: "recorded" }], error: null };
  } } as unknown as Parameters<typeof factory.createNewsletterEdition18CampaignRpcGateway>[0];
  const repository = factory.createNewsletterEdition18CampaignRepository(factory.createNewsletterEdition18CampaignRpcGateway(client));
  assert.equal(await repository.claimDelivery({ campaignId, tokenHash: "a".repeat(64), allowRetry: false }), null);
  await repository.recordAccepted({ deliveryId: campaignId, claimId: campaignId, providerMessageId: "mock-1", occurredAt: "2026-12-03T10:00:00Z" });
  await repository.recordFailed({ deliveryId: campaignId, claimId: campaignId, errorCode: "mock-rejection", retryable: false, occurredAt: "2026-12-03T10:00:00Z" });
  await repository.recordUnknown({ deliveryId: campaignId, claimId: campaignId, errorCode: "mock-unknown", occurredAt: "2026-12-03T10:00:00Z" });
  assert.equal(calls[0].args.p_allow_retry, false);
  assert.deepEqual(calls.map(c => c.name), ["claim_newsletter_campaign_delivery_v2", "record_newsletter_campaign_delivery_accepted", "record_newsletter_campaign_delivery_failed", "record_newsletter_campaign_delivery_unknown"]);
});

test("Ed18 gateway errors expose no provider/database diagnostic payload", async () => {
  const fixture = createEdition18MockSeal(), factory = fixture.repository();
  const client = { rpc: async () => ({ data: null, error: { message: "sensitive mock diagnostic not to expose" } }) } as unknown as Parameters<typeof factory.createNewsletterEdition18CampaignRpcGateway>[0];
  const repository = factory.createNewsletterEdition18CampaignRepository(factory.createNewsletterEdition18CampaignRpcGateway(client));
  await assert.rejects(() => repository.previewCampaign(fixture.campaign.newsletterEdition18CampaignIdentity()), error => {
    assert.ok(error instanceof Error);
    assert.equal(error.message, "Newsletter edition 18 persistence operation failed safely.");
    return true;
  });
});
