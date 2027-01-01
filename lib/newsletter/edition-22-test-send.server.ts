import "server-only";

import {
  executeNewsletterEdition22TestSend as executeNeutralTestSend,
  type NewsletterEdition22TestEnvironment,
  type NewsletterEdition22TestRequest,
  type NewsletterEdition22TestResult,
} from "@/lib/newsletter/edition-22-test-send";
import { loadNewsletterEdition22Source } from "@/lib/newsletter/edition-22-source.server";
import { FetchNewsletterResendClient } from "@/lib/newsletter/resend-client.server";
import {
  NEWSLETTER_PRODUCTION_REPLY_TO,
  NEWSLETTER_PRODUCTION_SENDER,
} from "@/lib/newsletter/resend-config.server";

export {
  NewsletterEdition22TestSendError,
  parseNewsletterEdition22TestArguments,
} from "@/lib/newsletter/edition-22-test-send";

export type ExecuteNewsletterEdition22ServerTestOptions = {
  request: NewsletterEdition22TestRequest;
  environment?: NewsletterEdition22TestEnvironment;
  logger?: (message: string) => void;
  projectRoot?: string;
};

export async function executeNewsletterEdition22TestSend(
  options: ExecuteNewsletterEdition22ServerTestOptions,
): Promise<NewsletterEdition22TestResult> {
  return executeNeutralTestSend({
    request: options.request,
    environment: options.environment,
    source: await loadNewsletterEdition22Source(options.projectRoot),
    sender: NEWSLETTER_PRODUCTION_SENDER,
    replyTo: NEWSLETTER_PRODUCTION_REPLY_TO,
    clientFactory: (apiKey) => new FetchNewsletterResendClient({ apiKey, closeResponseOnExit: true }),
    logger: options.logger,
  });
}

export function newsletterEdition22TestEnvironmentFromProcess(includeApiKey = false): NewsletterEdition22TestEnvironment {
  return {
    armed: process.env.NEWSLETTER_EDITION_22_TEST_SEND_ARMED,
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
