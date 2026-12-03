import {
  NewsletterEdition18CampaignError,
  executeNewsletterEdition18Campaign,
  newsletterEdition18CampaignEnvironmentFromProcess,
  parseNewsletterEdition18CampaignArguments,
} from "@/lib/newsletter/edition-18-campaign.server";

async function main(): Promise<void> {
  const request = parseNewsletterEdition18CampaignArguments(process.argv.slice(2));
  await executeNewsletterEdition18Campaign({
    request,
    environment: newsletterEdition18CampaignEnvironmentFromProcess(request.sendPrepared),
    logger: (message) => console.log(message),
  });
}

void main().catch((error: unknown) => {
  if (error instanceof NewsletterEdition18CampaignError) {
    console.error(error.message);
  } else {
    console.error("Edition 18 campaign failed safely.");
  }
  process.exitCode = 1;
});
