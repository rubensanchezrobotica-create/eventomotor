import "server-only";

import {
  executeNewsletterEdition18TestSend as executeNeutralTestSend,
  type NewsletterEdition18TestEnvironment,
  type NewsletterEdition18TestRequest,
  type NewsletterEdition18TestResult,
} from "@/lib/newsletter/edition-18-test-send";
import { loadNewsletterEdition18Source } from "@/lib/newsletter/edition-18-source.server";
import { FetchNewsletterResendClient } from "@/lib/newsletter/resend-client.server";
import {
  NEWSLETTER_PRODUCTION_REPLY_TO,
  NEWSLETTER_PRODUCTION_SENDER,
} from "@/lib/newsletter/resend-config.server";

export {
  NewsletterEdition18TestSendError,
  parseNewsletterEdition18TestArguments,
} from "@/lib/newsletter/edition-18-test-send";

export type ExecuteNewsletterEdition18ServerTestOptions = {
  request: NewsletterEdition18TestRequest;
  environment?: NewsletterEdition18TestEnvironment;
  logger?: (message: string) => void;
  projectRoot?: string;
};

export async function executeNewsletterEdition18TestSend(
  options: ExecuteNewsletterEdition18ServerTestOptions,
): Promise<NewsletterEdition18TestResult> {
  return executeNeutralTestSend({
    request: options.request,
    environment: options.environment,
    source: await loadNewsletterEdition18Source(options.projectRoot),
    sender: NEWSLETTER_PRODUCTION_SENDER,
    replyTo: NEWSLETTER_PRODUCTION_REPLY_TO,
    clientFactory: (apiKey) => new FetchNewsletterResendClient({ apiKey }),
    logger: options.logger,
  });
}

export function newsletterEdition18TestEnvironmentFromProcess(includeApiKey = false): NewsletterEdition18TestEnvironment {
  return {
    armed: process.env.NEWSLETTER_EDITION_18_TEST_SEND_ARMED,
    apiKey: includeApiKey ? process.env.NEWSLETTER_RESEND_API_KEY : undefined,
    ci: process.env.CI,
    mailTransport: process.env.NEWSLETTER_MAIL_TRANSPORT,
    newsletterMode: process.env.NEWSLETTER_MODE,
    nodeEnv: process.env.NODE_ENV,
    recipientAllowlist: process.env.NEWSLETTER_TEST_RECIPIENT_ALLOWLIST,
    vercel: process.env.VERCEL,
    vercelEnv: process.env.VERCEL_ENV,
  };
}
