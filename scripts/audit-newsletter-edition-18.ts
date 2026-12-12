import "server-only";

import { newsletterEdition18CampaignIdentity } from "@/lib/newsletter/edition-18-campaign";
import { createConfiguredNewsletterEdition18CampaignRepository } from "@/lib/newsletter/edition-18-campaign-repository.server";
import { validateEdition18SourceIntegrity } from "@/lib/newsletter/edition-18-content";
import { loadNewsletterEdition18Source } from "@/lib/newsletter/edition-18-source.server";
import {
  validateNewsletterEdition18SnapshotAudit,
  type NewsletterEdition18ExpectedSnapshotStatus,
} from "@/lib/newsletter/edition-18-snapshot-audit";

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  if (
    argv.length !== 2 || argv[0] !== "--expect-status" ||
    (argv[1] !== "prepared" && argv[1] !== "completed")
  ) throw new Error("invalid_audit_arguments");
  if (process.env.CI !== undefined || process.env.VERCEL !== undefined || process.env.VERCEL_ENV !== undefined) {
    throw new Error("remote_runtime_blocked");
  }
  validateEdition18SourceIntegrity(await loadNewsletterEdition18Source());
  const repository = createConfiguredNewsletterEdition18CampaignRepository();
  if (!repository) throw new Error("supabase_connection_unavailable");
  const audit = await repository.auditFrozenCampaign(newsletterEdition18CampaignIdentity());
  console.log(`CAMPAIGN_ID=${audit.campaignId}`);
  console.log(`CAMPAIGN_STATUS=${audit.campaignStatus}`);
  console.log(`AUDIENCE_FROZEN_AT=${audit.audienceFrozenAt}`);
  console.log(`DELIVERIES_TOTAL=${audit.deliveryCount}`);
  console.log(`DELIVERIES_PREPARED=${audit.preparedCount}`);
  console.log(`DELIVERIES_SENDING=${audit.sendingCount}`);
  console.log(`DELIVERIES_ACCEPTED=${audit.acceptedCount}`);
  console.log(`DELIVERIES_FAILED=${audit.failedCount}`);
  console.log(`DELIVERIES_UNKNOWN=${audit.unknownCount}`);
  console.log(`FROZEN_NATIONAL=${audit.nationalCount}`);
  console.log(`FROZEN_MADRID=${audit.madridCount}`);
  console.log(`DUPLICATE_SUBSCRIBERS=${audit.duplicateSubscriberCount}`);
  console.log(`DUPLICATE_EMAILS=${audit.duplicateEmailCount}`);
  console.log(`INVALID_VARIANTS=${audit.invalidVariantCount}`);
  validateNewsletterEdition18SnapshotAudit(audit, argv[1] as NewsletterEdition18ExpectedSnapshotStatus);
  console.log("SNAPSHOT_AUDIT=PASS");
}

void main().catch(() => {
  console.error("Edition 18 snapshot audit failed safely.");
  process.exitCode = 1;
});
