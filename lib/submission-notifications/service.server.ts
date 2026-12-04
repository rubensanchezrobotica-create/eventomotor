import "server-only";
import { createHmac } from "node:crypto";
import { DomUtils, parseDocument } from "htmlparser2";
import { after } from "next/server";
import { createSupabaseServerClient, type EventSubmissionInsert } from "@/lib/supabase";
import { EVENTOMOTOR_ORIGIN, eventPublicUrl, isMailbox, isSubmissionId } from "./model";
import { buildSubmissionMail } from "./templates";
import { sendSubmissionMail } from "./delivery.server";

type Client = NonNullable<ReturnType<typeof createSupabaseServerClient>>;

export const submissionIntakeEnabled = () => process.env.EVENT_SUBMISSION_INTAKE_ENABLED === "true";
const submissionWorkerPaused = () => process.env.EVENT_SUBMISSION_WORKER_PAUSED === "true";

export function legacySubmissionMailEnabled() {
  return !submissionIntakeEnabled() && process.env.VERCEL_ENV === "production"
    && process.env.EVENT_SUBMISSION_LEGACY_SMTP_ENABLED === "true";
}

export function submissionWebhookSettings() {
  const from = process.env.EVENT_SUBMISSION_MAIL_FROM?.trim() || "";
  const webhookSecret = process.env.EVENT_SUBMISSION_RESEND_WEBHOOK_SECRET || "";
  return process.env.VERCEL_ENV === "production" && isMailbox(from) && /^whsec_[a-zA-Z0-9+/=]+$/.test(webhookSecret)
    ? { from, webhookSecret } : null;
}

export function submissionMailSettings() {
  const mode = process.env.EVENT_SUBMISSION_MAIL_TRANSPORT;
  if (!submissionIntakeEnabled() || submissionWorkerPaused() || (mode !== "canary" && mode !== "resend")) return null;
  const webhook = submissionWebhookSettings();
  const apiKey = process.env.EVENT_SUBMISSION_RESEND_API_KEY || "";
  const admin = process.env.EVENT_SUBMISSION_MAIL_ADMIN?.trim() || "";
  const replyTo = process.env.EVENT_SUBMISSION_MAIL_REPLY_TO?.trim() || admin;
  const canaryContact = process.env.EVENT_SUBMISSION_MAIL_CANARY_TO?.trim().toLowerCase() || "";
  const canaryId = process.env.EVENT_SUBMISSION_MAIL_CANARY_SUBMISSION_ID?.trim() || "";
  if (!webhook || !/^re_[a-zA-Z0-9_-]{16,}$/.test(apiKey) || !isMailbox(admin) || !isMailbox(replyTo)
    || (mode === "canary" && (!isMailbox(canaryContact) || canaryContact !== admin.toLowerCase() || !isSubmissionId(canaryId)))
    || (mode === "resend" && (canaryContact !== "" || canaryId !== ""))) return null;
  return {
    apiKey, from: webhook.from, admin: mode === "canary" ? canaryContact : admin, replyTo,
    canaryContact: mode === "canary" ? canaryContact : null,
    canaryId: mode === "canary" ? canaryId : null,
  };
}

export function submissionRecipientLimit(value = process.env.EVENT_SUBMISSION_RECIPIENT_DAILY_LIMIT) {
  return value && /^[2-8]$/.test(value) ? Number(value) : 5;
}

export function submissionIntakeKeys(submission: EventSubmissionInsert, clientAddress: string, secret: string) {
  const digest = (label: string, value: string) => createHmac("sha256", secret).update(label + "\0" + value).digest("hex");
  const email = submission.contact_email.toLowerCase();
  const identity = [
    email, submission.event_name, submission.start_date, submission.city, submission.province,
  ].map((value) => (value || "").trim().normalize("NFKC").toLowerCase());
  const content = [
    submission.end_date, submission.venue, submission.discipline, submission.vehicle_type,
    submission.source_url, submission.ticket_url, submission.description, submission.organizer_name,
    submission.contact_phone, submission.poster_url,
  ].map((value) => (value || "").trim().normalize("NFC"));
  return {
    p_fingerprint: digest("submission", JSON.stringify([identity, content])),
    p_event_key: digest("event", JSON.stringify(identity)),
    p_client_key: digest("client", clientAddress),
    p_recipient_key: digest("recipient", email),
  };
}

type PublicEvent = { title: string; start: string; end: string | null };

export async function publishedEventIsReadable(url: string, event: PublicEvent, request: typeof fetch = fetch) {
  if (!url.startsWith(EVENTOMOTOR_ORIGIN + "/evento/") || !event.title || !event.start) return false;
  try {
    const response = await request(url, {
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(5_000),
    });
    if (response.status !== 200 || !response.headers.get("content-type")?.includes("text/html")) return false;
    const doc = parseDocument(await response.text());
    const canonicals = DomUtils.findAll((node) =>
      node.name === "link" && node.attribs.rel?.toLowerCase().split(/\s+/).includes("canonical"), doc);
    if (canonicals.length !== 1 || canonicals[0].attribs.href !== url) return false;
    const scripts = DomUtils.findAll((node) =>
      node.name === "script" && node.attribs.type === "application/ld+json", doc);
    return scripts.some((script) => {
      try {
        const data = JSON.parse(DomUtils.textContent(script)) as Record<string, unknown> | null;
        return data?.["@type"] === "Event" && data.url === url && data.name === event.title
          && data.startDate === event.start && data.endDate === (event.end || event.start)
          && !["https://schema.org/EventCancelled", "https://schema.org/EventPostponed"].includes(String(data.eventStatus));
      } catch {
        return false;
      }
    });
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
  if (!submissionIntakeEnabled()) return { processed: 0, state: "disabled" as const };
  const client = createSupabaseServerClient();
  if (!client) return { processed: 0, state: "unavailable" as const };
  const settings = submissionMailSettings();
  const reminders = process.env.EVENT_SUBMISSION_REMINDERS_ENABLED === "true"
    && !submissionWorkerPaused() && process.env.EVENT_SUBMISSION_MAIL_TRANSPORT !== "canary";
  if (!options.submissionId) {
    const maintenance = await client.rpc("submission_mail_maintain");
    if (maintenance.error) throw new Error("Unable to record scheduled submission maintenance.");
    if (reminders) {
      const reminder = await client.rpc("submission_mail_remind");
      if (reminder.error) throw new Error("Unable to enqueue submission reminders.");
    }
  }
  if (!settings) {
    const paused = submissionWorkerPaused() || !process.env.EVENT_SUBMISSION_MAIL_TRANSPORT
      || process.env.EVENT_SUBMISSION_MAIL_TRANSPORT === "disabled";
    return { processed: 0, state: paused ? "paused" as const : "unavailable" as const };
  }
  if (settings.canaryId && options.submissionId && options.submissionId !== settings.canaryId) {
    return { processed: 0, state: "canary" as const };
  }
  let processed = 0;
  while (processed < options.limit && await processNext(client, settings, reminders, settings.canaryId ?? options.submissionId)) processed++;
  return { processed, state: settings.canaryContact ? "canary" as const : "ready" as const };
}

async function processNext(
  client: Client, settings: NonNullable<ReturnType<typeof submissionMailSettings>>, reminders: boolean, submissionId?: string,
) {
  const claimed = await client.rpc("submission_mail_claim", {
    ...(submissionId ? { p_submission_id: submissionId } : {}),
    ...(settings.canaryContact ? { p_canary_contact: settings.canaryContact } : {}),
    p_reminders: reminders,
  });
  if (claimed.error) throw new Error("Unable to claim submission notification.");
  const job = claimed.data;
  if (!job) return false;

  if (job.kind === "organizer_published") {
    const url = eventPublicUrl(job.event_slug);
    if (!url || !job.event_title || !job.event_start || !(await publishedEventIsReadable(url, {
      title: job.event_title, start: job.event_start, end: job.event_end,
    }))) {
      const deferred = await client.rpc("submission_mail_defer", { p_id: job.id, p_lease: job.lease, p_reason: "public_page_pending" });
      if (deferred.error || !deferred.data) throw new Error("Unable to defer publication notification.");
      return true;
    }
  }
  const mail = buildSubmissionMail(job, settings);
  if (!mail) {
    const blocked = await client.rpc("submission_mail_defer", { p_id: job.id, p_lease: job.lease, p_reason: "invalid_message" });
    if (blocked.error || !blocked.data) throw new Error("Unable to block invalid message.");
    return true;
  }
  const frozen = await client.rpc("submission_mail_prepare", {
    p_id: job.id, p_lease: job.lease, p_payload: mail,
    ...(settings.canaryContact ? { p_canary_contact: settings.canaryContact } : {}),
  });
  if (frozen.error) throw new Error("Unable to prepare submission notification.");
  if (!frozen.data) return false;

  const outcome = await sendSubmissionMail(settings.apiKey, job.id, frozen.data);
  const finished = await client.rpc("submission_mail_finish", {
    p_id: job.id,
    p_lease: job.lease,
    p_result: outcome.result,
    p_error: outcome.code ?? null,
    p_provider_id: outcome.providerId ?? null,
    p_delay_seconds: Math.max([30, 120, 600, 1800, 3600][job.attempts] ?? 3600, outcome.delaySeconds ?? 0),
  });
  if (finished.error || finished.data !== true) throw new Error("Unable to record submission notification outcome.");
  return true;
}
