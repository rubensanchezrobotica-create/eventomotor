import { Webhook } from "svix";
import { createSupabaseServerClient } from "@/lib/supabase";
import { isSubmissionId } from "@/lib/submission-notifications/model";
import { submissionWebhookSettings } from "@/lib/submission-notifications/service.server";

export const runtime = "nodejs";

const deliveryTypes = new Set(["delivered", "bounced", "complained", "failed", "suppressed"]);

export async function POST(request: Request) {
  const settings = submissionWebhookSettings();
  if (!settings) return new Response(null, { status: 404 });

  let event: { type?: string; created_at?: string; data?: { email_id?: string; from?: string } };
  try {
    const body = await request.text();
    if (Buffer.byteLength(body) > 64 * 1024) return new Response(null, { status: 413 });
    event = new Webhook(settings.webhookSecret).verify(body, {
      "svix-id": request.headers.get("svix-id") ?? "",
      "svix-timestamp": request.headers.get("svix-timestamp") ?? "",
      "svix-signature": request.headers.get("svix-signature") ?? "",
    }) as typeof event;
  } catch {
    return new Response(null, { status: 400 });
  }

  const rawFrom = typeof event?.data?.from === "string" ? event.data.from : "";
  const from = (rawFrom.match(/<([^<>]+)>$/)?.[1] ?? rawFrom).toLowerCase();
  const type = typeof event?.type === "string" && event.type.startsWith("email.") ? event.type.slice(6) : "";
  if (from !== settings.from.toLowerCase() || !deliveryTypes.has(type)) {
    return new Response(null, { status: 204 });
  }
  const occurredAt = typeof event.created_at === "string" ? Date.parse(event.created_at) : NaN;
  if (!isSubmissionId(event.data?.email_id) || !Number.isFinite(occurredAt) || occurredAt > Date.now() + 300_000) {
    return new Response(null, { status: 400 });
  }
  const client = createSupabaseServerClient();
  if (!client) return new Response(null, { status: 503 });
  const result = await client.rpc("submission_mail_delivery", {
    p_provider_id: event.data.email_id, p_type: type, p_occurred_at: new Date(occurredAt).toISOString(),
  });
  // Resend retries if a signed delivery arrives before its provider ID is committed.
  return new Response(null, { status: result.error || !result.data ? 503 : 204 });
}
