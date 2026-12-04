import "server-only";
import { createHmac } from "node:crypto";
import { after } from "next/server";
import { createSupabaseServerClient, type EventSubmissionInsert } from "@/lib/supabase";
import { eventPublicUrl, isMailbox } from "./model";
import { buildSubmissionMail } from "./templates";
import { sendSubmissionMail, type DeliveryOutcome } from "./delivery.server";

type Client = NonNullable<ReturnType<typeof createSupabaseServerClient>>;

export function submissionMailEnabled() {
  return process.env.EVENT_SUBMISSION_MAIL_ENABLED === "true";
}

export function submissionMailSettings() {
  const apiKey = process.env.EVENT_SUBMISSION_RESEND_API_KEY || "";
  const from = process.env.EVENT_SUBMISSION_MAIL_FROM || "";
  const admin = process.env.EVENT_SUBMISSION_MAIL_ADMIN || "";
  const replyTo = process.env.EVENT_SUBMISSION_MAIL_REPLY_TO || admin;
  const webhookSecret = process.env.EVENT_SUBMISSION_RESEND_WEBHOOK_SECRET || "";
  if (process.env.VERCEL_ENV !== "production" || !/^re_[a-zA-Z0-9_-]{16,}$/.test(apiKey)
    || ![from, admin, replyTo].every(isMailbox) || !/^whsec_[a-zA-Z0-9+/=]+$/.test(webhookSecret)) return null;
  return { apiKey, from, admin, replyTo, webhookSecret };
}

export function submissionIntakeKeys(submission: EventSubmissionInsert, clientAddress: string, secret: string) {
  const digest = (label: string, value: string) => createHmac("sha256", secret).update(label + "\0" + value).digest("hex");
  const email = submission.contact_email.toLowerCase();
  const identity = [
    email, submission.event_name, submission.start_date, submission.city, submission.province,
  ].map((value) => (value || "").trim().normalize("NFKC").toLowerCase());
  return {
    p_fingerprint: digest("submission", JSON.stringify(identity)),
    p_client_key: digest("client", clientAddress),
    p_recipient_key: digest("recipient", email),
  };
}

export async function publishedEventIsReadable(url: string, request: typeof fetch = fetch) {
  try {
    const response = await request(url, {
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(5_000),
    });
    if (response.status !== 200 || !response.headers.get("content-type")?.includes("text/html")) return false;
    const canonical = (await response.text()).match(/<link\b[^>]*\brel="canonical"\s+href="([^"]+)"/i)?.[1];
    return canonical === url;
  } catch {
    return false;
  }
}

export function scheduleSubmissionMail(submissionId: string) {
  if (!submissionMailSettings()) return;
  after(async () => {
    try {
      await processSubmissionMail({ submissionId, limit: 2 });
    } catch {
      console.error("Event submission notification worker could not complete its database operation.");
    }
  });
}

export async function processSubmissionMail(options: { submissionId?: string; limit: number }) {
  const settings = submissionMailSettings();
  const client = createSupabaseServerClient();
  if (!submissionMailEnabled() || !settings || !client) return { attempted: 0, ready: false };
  if (!options.submissionId) {
    const reminder = await client.rpc("submission_mail_remind");
    if (reminder.error) throw new Error("Unable to enqueue submission reminders.");
  }
  let attempted = 0;
  while (attempted < options.limit && await processNext(client, settings, options.submissionId)) attempted++;
  return { attempted, ready: true };
}

async function processNext(client: Client, settings: NonNullable<ReturnType<typeof submissionMailSettings>>, submissionId?: string) {
  const claimed = await client.rpc("submission_mail_claim", submissionId ? { p_submission_id: submissionId } : {});
  if (claimed.error) throw new Error("Unable to claim submission notification.");
  const job = claimed.data;
  if (!job) return false;

  const mail = buildSubmissionMail(job, settings);
  const eventUrl = eventPublicUrl(job.event_slug);
  let outcome: DeliveryOutcome;
  if (!mail) {
    outcome = { result: "permanent", code: "invalid_message" };
  } else if (job.kind === "organizer_published" && (!eventUrl || !(await publishedEventIsReadable(eventUrl)))) {
    outcome = { result: "retry", code: "public_page_pending", delaySeconds: 300 };
  } else {
    const frozen = await client.rpc("submission_mail_prepare", {
      p_id: job.id, p_lease: job.lease, p_payload: mail,
    });
    if (frozen.error) throw new Error("Unable to prepare submission notification.");
    if (!frozen.data) return true;
    outcome = await sendSubmissionMail(settings.apiKey, job.id, frozen.data);
  }

  const finished = await client.rpc("submission_mail_finish", {
    p_id: job.id,
    p_lease: job.lease,
    p_result: outcome.result,
    p_error: outcome.code ?? null,
    p_provider_id: outcome.providerId ?? null,
    p_delay_seconds: Math.max([30, 120, 600, 1800, 3600][job.attempt - 1] ?? 3600, outcome.delaySeconds ?? 0),
  });
  if (finished.error || finished.data !== true) throw new Error("Unable to record submission notification outcome.");
  return true;
}
