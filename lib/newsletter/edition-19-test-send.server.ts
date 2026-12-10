import "server-only";

import {
  executeNewsletterEdition19TestSend as executeNeutralTestSend,
  type NewsletterEdition19TestEnvironment,
  type NewsletterEdition19TestRequest,
  type NewsletterEdition19TestResult,
} from "@/lib/newsletter/edition-19-test-send";
import { loadNewsletterEdition19Source } from "@/lib/newsletter/edition-19-source.server";
import { FetchNewsletterResendClient } from "@/lib/newsletter/resend-client.server";
import {
  NEWSLETTER_PRODUCTION_REPLY_TO,
  NEWSLETTER_PRODUCTION_SENDER,
} from "@/lib/newsletter/resend-config.server";

export {
  NewsletterEdition19TestSendError,
  parseNewsletterEdition19TestArguments,
} from "@/lib/newsletter/edition-19-test-send";

export type ExecuteNewsletterEdition19ServerTestOptions = {
  request: NewsletterEdition19TestRequest;
  environment?: NewsletterEdition19TestEnvironment;
  logger?: (message: string) => void;
  projectRoot?: string;
};

export async function executeNewsletterEdition19TestSend(
  options: ExecuteNewsletterEdition19ServerTestOptions,
): Promise<NewsletterEdition19TestResult> {
  return executeNeutralTestSend({
    request: options.request,
    environment: options.environment,
    source: await loadNewsletterEdition19Source(options.projectRoot),
    sender: NEWSLETTER_PRODUCTION_SENDER,
    replyTo: NEWSLETTER_PRODUCTION_REPLY_TO,
    clientFactory: (apiKey) => new FetchNewsletterResendClient({ apiKey, closeResponseOnExit: true }),
    logger: options.logger,
  });
}

export function newsletterEdition19TestEnvironmentFromProcess(includeApiKey = false): NewsletterEdition19TestEnvironment {
  return {
    armed: process.env.NEWSLETTER_EDITION_19_TEST_SEND_ARMED,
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
