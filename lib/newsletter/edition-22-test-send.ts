import {
  NEWSLETTER_EDITION_22_REPLY_TO,
  NEWSLETTER_EDITION_22_SENDER,
  type NewsletterEdition22Source,
  prepareEdition22Content,
} from "@/lib/newsletter/edition-22-content";
import { NEWSLETTER_EDITION_22_SUBJECT } from "@/lib/newsletter/edition-22-editorial";

export const NEWSLETTER_EDITION_22_TEST_RECIPIENT = "rubensanchezrobotica@gmail.com";
export const NEWSLETTER_EDITION_22_TEST_ARMED_VALUE = "edition22-protected-gmail-test-2027-01-01";
export const NEWSLETTER_EDITION_22_TEST_CONFIRM_PHRASE = "SEND-EDITION-22-TEST";
export const NEWSLETTER_EDITION_22_TEST_SUBJECT = "[PRUEBA] " + NEWSLETTER_EDITION_22_SUBJECT;
export const NEWSLETTER_EDITION_22_TEST_IDEMPOTENCY_KEY = "edition22-madrid-gmail-qa-20270101-v1";
export const NEWSLETTER_EDITION_22_SAFE_TEST_UNSUBSCRIBE_URL =
  "https://www.eventomotor.com/newsletter/unsubscribe?token=edition22-gmail-test-token-fixture-000000000000";

const PROVIDER_ID = /^[A-Za-z0-9_./:+-]{1,200}$/;

export type NewsletterEdition22TestRequest = {
  send: boolean;
  to?: string;
  confirmTo?: string;
  confirmPhrase?: string;
  variant?: string;
};

export type NewsletterEdition22TestEnvironment = {
  armed?: string;
  apiKey?: string;
  ci?: string;
  mailTransport?: string;
  newsletterMode?: string;
  nodeEnv?: string;
  recipientAllowlist?: string;
  vercel?: string;
  vercelEnv?: string;
};

export type NewsletterEdition22TestEmailPayload = {
  from: string;
  to: readonly [string];
  replyTo: string;
  subject: string;
  html: string;
  text: string;
  idempotencyKey: string;
};

export type NewsletterEdition22TestClientResult =
  | { status: "accepted"; providerMessageId: string }
  | { status: "provider_error"; httpStatus: number | null }
  | { status: "timeout" }
  | { status: "invalid_response"; httpStatus: number };

export interface NewsletterEdition22TestClient {
  sendEmail(payload: NewsletterEdition22TestEmailPayload): Promise<NewsletterEdition22TestClientResult>;
}

export type NewsletterEdition22TestResult =
  | { status: "dry_run"; recipient: string; subject: string; providerCalled: false }
  | { status: "accepted"; recipient: string; subject: string; providerCalled: true; providerMessageId: string };

export type ExecuteNewsletterEdition22TestOptions = {
  request: NewsletterEdition22TestRequest;
  source: NewsletterEdition22Source;
  sender: string;
  replyTo: string;
  environment?: NewsletterEdition22TestEnvironment;
  clientFactory?: (apiKey: string) => NewsletterEdition22TestClient;
  logger?: (message: string) => void;
};

export class NewsletterEdition22TestSendError extends Error {
  constructor(readonly code: string) {
    super("Edition 22 test send blocked: " + code + ".");
    this.name = "NewsletterEdition22TestSendError";
  }
}

function fail(code: string): never {
  throw new NewsletterEdition22TestSendError(code);
}

function assertEnvironment(environment: NewsletterEdition22TestEnvironment): void {
  if (environment.ci !== undefined) fail("ci_blocked");
  if (environment.vercel !== undefined || environment.vercelEnv !== undefined) fail("vercel_blocked");
  if (environment.nodeEnv === "production") fail("production_runtime_blocked");
  if (environment.newsletterMode !== "test") fail("mode_not_test");
  if (environment.mailTransport !== "resend") fail("transport_not_resend");
  if (environment.recipientAllowlist !== NEWSLETTER_EDITION_22_TEST_RECIPIENT) fail("allowlist_invalid");
}

function assertApiKey(apiKey: string | undefined): asserts apiKey is string {
  if (
    !apiKey || apiKey.length < 20 || apiKey.length > 500 ||
    apiKey !== apiKey.trim() || /[\s\u0000-\u001f\u007f]/.test(apiKey)
  ) fail("api_key_unavailable");
}

export async function executeNewsletterEdition22TestSend(
  options: ExecuteNewsletterEdition22TestOptions,
): Promise<NewsletterEdition22TestResult> {
  const environment = options.environment ?? {};
  const request = options.request;
  const logger = options.logger ?? (() => undefined);
  assertEnvironment(environment);
  if (options.sender !== NEWSLETTER_EDITION_22_SENDER || options.replyTo !== NEWSLETTER_EDITION_22_REPLY_TO) {
    fail("mail_identity_invalid");
  }
  if (request.to !== NEWSLETTER_EDITION_22_TEST_RECIPIENT) fail("recipient_not_allowed");
  if (request.variant !== "madrid") fail("variant_not_allowed");
  if (request.send) {
    if (request.confirmTo !== request.to) fail("recipient_confirmation_mismatch");
    if (request.confirmPhrase !== NEWSLETTER_EDITION_22_TEST_CONFIRM_PHRASE) fail("confirmation_phrase_invalid");
    if (environment.armed !== NEWSLETTER_EDITION_22_TEST_ARMED_VALUE) fail("send_not_armed");
  }

  // This checks the eight exact assets, both sealed renders and the manifest
  // before selecting the Madrid projection; no database is involved.
  const content = prepareEdition22Content(
    options.source,
    "madrid",
    NEWSLETTER_EDITION_22_SAFE_TEST_UNSUBSCRIBE_URL,
  );
  if (content.html.includes("PREVIEW LOCAL") || /src="https:\/\/www\.eventomotor\.com\/newsletter\/(?!2027-01-01\/)/.test(content.html) || content.html.includes('src="assets/')) {
    fail("content_not_sendable");
  }

  if (!request.send) {
    logger("EDITION_22_PROTECTED_TEST_VALIDATION=PASS");
    logger("CONTENT_VARIANT=madrid");
    logger("TARGET_RECIPIENT_COUNT=1");
    logger("PROVIDER_CALLED=NO");
    return {
      status: "dry_run",
      recipient: NEWSLETTER_EDITION_22_TEST_RECIPIENT,
      subject: NEWSLETTER_EDITION_22_TEST_SUBJECT,
      providerCalled: false,
    };
  }

  assertApiKey(environment.apiKey);
  if (!options.clientFactory) fail("client_unavailable");

  const client = options.clientFactory(environment.apiKey);
  let result: NewsletterEdition22TestClientResult;
  logger("PROVIDER_CALL_ATTEMPTED=YES");
  try {
    result = await client.sendEmail({
      from: options.sender,
      to: [NEWSLETTER_EDITION_22_TEST_RECIPIENT],
      replyTo: options.replyTo,
      subject: NEWSLETTER_EDITION_22_TEST_SUBJECT,
      html: content.html,
      text: content.text,
      idempotencyKey: NEWSLETTER_EDITION_22_TEST_IDEMPOTENCY_KEY,
    });
  } catch {
    fail("provider_result_unknown_no_retry");
  }
  if (result.status !== "accepted") fail("provider_" + result.status + "_no_retry");
  if (!PROVIDER_ID.test(result.providerMessageId)) fail("provider_response_invalid_no_retry");

  logger("EDITION_22_PROTECTED_TEST_VALIDATION=PASS");
  logger("CONTENT_VARIANT=madrid");
  logger("TARGET_RECIPIENT_COUNT=1");
  logger("PROVIDER_CALL_COUNT=1");
  logger("PROVIDER_ACCEPTED=YES");
  logger("PROVIDER_MESSAGE_ID=" + result.providerMessageId);
  return {
    status: "accepted",
    recipient: NEWSLETTER_EDITION_22_TEST_RECIPIENT,
    subject: NEWSLETTER_EDITION_22_TEST_SUBJECT,
    providerCalled: true,
    providerMessageId: result.providerMessageId,
  };
}

export function parseNewsletterEdition22TestArguments(argv: readonly string[]): NewsletterEdition22TestRequest {
  const request: NewsletterEdition22TestRequest = { send: false };
  const seen = new Set<string>();
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (!arg || seen.has(arg)) fail("duplicate_or_empty_argument");
    seen.add(arg);
    if (arg === "--send") { request.send = true; continue; }
    if (!["--to", "--confirm-to", "--confirm-phrase", "--variant"].includes(arg)) fail("unknown_argument");
    const value = argv[++index];
    if (!value || value.startsWith("--")) fail("argument_value_missing");
    if (arg === "--to") request.to = value;
    if (arg === "--confirm-to") request.confirmTo = value;
    if (arg === "--confirm-phrase") request.confirmPhrase = value;
    if (arg === "--variant") request.variant = value;
  }
  return request;
}
