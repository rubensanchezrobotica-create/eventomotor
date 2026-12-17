import "server-only";

import {
  executeNewsletterEdition20TestSend as executeNeutralTestSend,
  type NewsletterEdition20TestEnvironment,
  type NewsletterEdition20TestRequest,
  type NewsletterEdition20TestResult,
} from "@/lib/newsletter/edition-20-test-send";
import { loadNewsletterEdition20Source } from "@/lib/newsletter/edition-20-source.server";
import { FetchNewsletterResendClient } from "@/lib/newsletter/resend-client.server";
import {
  NEWSLETTER_PRODUCTION_REPLY_TO,
  NEWSLETTER_PRODUCTION_SENDER,
} from "@/lib/newsletter/resend-config.server";

export {
  NewsletterEdition20TestSendError,
  parseNewsletterEdition20TestArguments,
} from "@/lib/newsletter/edition-20-test-send";

export type ExecuteNewsletterEdition20ServerTestOptions = {
  request: NewsletterEdition20TestRequest;
  environment?: NewsletterEdition20TestEnvironment;
  logger?: (message: string) => void;
  projectRoot?: string;
};

export async function executeNewsletterEdition20TestSend(
  options: ExecuteNewsletterEdition20ServerTestOptions,
): Promise<NewsletterEdition20TestResult> {
  return executeNeutralTestSend({
    request: options.request,
    environment: options.environment,
    source: await loadNewsletterEdition20Source(options.projectRoot),
    sender: NEWSLETTER_PRODUCTION_SENDER,
    replyTo: NEWSLETTER_PRODUCTION_REPLY_TO,
    clientFactory: (apiKey) => new FetchNewsletterResendClient({ apiKey, closeResponseOnExit: true }),
    logger: options.logger,
  });
}

export function newsletterEdition20TestEnvironmentFromProcess(includeApiKey = false): NewsletterEdition20TestEnvironment {
  return {
    armed: process.env.NEWSLETTER_EDITION_20_TEST_SEND_ARMED,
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

