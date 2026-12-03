import "server-only";

import {
  executeNewsletterEdition18Campaign as executeNeutralCampaign,
  type NewsletterEdition18CampaignEnvironment,
  type NewsletterEdition18CampaignRequest,
  type NewsletterEdition18CampaignResult,
  type NewsletterEdition18PreparedCampaignSeal,
} from "@/lib/newsletter/edition-18-campaign";
import { createConfiguredNewsletterEdition18CampaignRepository } from "@/lib/newsletter/edition-18-campaign-repository.server";
import { loadNewsletterEdition18Source } from "@/lib/newsletter/edition-18-source.server";
import { createOpaqueNewsletterToken, hashNewsletterToken } from "@/lib/newsletter/crypto.server";
import { FetchNewsletterResendClient } from "@/lib/newsletter/resend-client.server";
import { NEWSLETTER_PRODUCTION_REPLY_TO, NEWSLETTER_PRODUCTION_SENDER } from "@/lib/newsletter/resend-config.server";

export {
  NewsletterEdition18CampaignError,
  parseNewsletterEdition18CampaignArguments,
} from "@/lib/newsletter/edition-18-campaign";

export type ExecuteNewsletterEdition18CampaignServerOptions = {
  request: NewsletterEdition18CampaignRequest;
  environment?: NewsletterEdition18CampaignEnvironment;
  projectRoot?: string;
  logger?: (message: string) => void;
};

function preparedSealFromProcess(): NewsletterEdition18PreparedCampaignSeal | null {
  const campaignId = process.env.NEWSLETTER_EDITION_18_PREPARED_CAMPAIGN_ID;
  const deliveryCount = process.env.NEWSLETTER_EDITION_18_PREPARED_DELIVERY_COUNT;
  const nationalCount = process.env.NEWSLETTER_EDITION_18_PREPARED_NATIONAL_COUNT;
  const madridCount = process.env.NEWSLETTER_EDITION_18_PREPARED_MADRID_COUNT;
  if ([campaignId, deliveryCount, nationalCount, madridCount].every((value) => value === undefined)) return null;
  return {
    campaignId: campaignId ?? "",
    deliveryCount: Number(deliveryCount),
    variantCounts: { national: Number(nationalCount), madrid: Number(madridCount) },
  };
}

export function newsletterEdition18CampaignEnvironmentFromProcess(includeApiKey = false): NewsletterEdition18CampaignEnvironment {
  return {
    armed: process.env.NEWSLETTER_EDITION_18_CAMPAIGN_ARMED,
    apiKey: includeApiKey ? process.env.NEWSLETTER_RESEND_API_KEY : undefined,
    ci: process.env.CI,
    mailTransport: process.env.NEWSLETTER_MAIL_TRANSPORT,
    newsletterMode: process.env.NEWSLETTER_MODE,
    nodeEnv: process.env.NODE_ENV,
    publicLaunchEnabled: process.env.NEWSLETTER_PUBLIC_LAUNCH_ENABLED,
    vercel: process.env.VERCEL,
    vercelEnv: process.env.VERCEL_ENV,
  };
}

export async function executeNewsletterEdition18Campaign(options: ExecuteNewsletterEdition18CampaignServerOptions): Promise<NewsletterEdition18CampaignResult> {
  const source = await loadNewsletterEdition18Source(options.projectRoot);
  const repository = createConfiguredNewsletterEdition18CampaignRepository();
  if (!repository) throw new Error("Newsletter edition 18 persistence is unavailable.");
  return executeNeutralCampaign({
    request: options.request,
    environment: options.environment,
    source,
    repository,
    sender: NEWSLETTER_PRODUCTION_SENDER,
    replyTo: NEWSLETTER_PRODUCTION_REPLY_TO,
    clientFactory: (apiKey) => new FetchNewsletterResendClient({ apiKey }),
    tokenFactory: createOpaqueNewsletterToken,
    tokenHasher: hashNewsletterToken,
    logger: options.logger,
    preparedCampaignSeal: options.request.sendPrepared ? preparedSealFromProcess() : null,
  });
}
