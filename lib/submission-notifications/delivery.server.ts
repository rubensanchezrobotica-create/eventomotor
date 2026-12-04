import "server-only";
import { isMailbox, isSubmissionId } from "./model";
import type { MailPayload } from "./templates";

export type DeliveryOutcome = {
  result: "accepted" | "permanent" | "retry" | "uncertain";
  code?: string;
  providerId?: string;
  delaySeconds?: number;
};

export function resendDelay(value: string | null, now = Date.now()) {
  if (!value) return undefined;
  const seconds = /^\d+$/.test(value) ? Number(value) : Math.ceil((Date.parse(value) - now) / 1000);
  return Number.isFinite(seconds) ? Math.min(86_400, Math.max(15, seconds)) : undefined;
}

export async function sendSubmissionMail(
  apiKey: string,
  jobId: string,
  payload: MailPayload,
  request: typeof fetch = fetch,
  timeoutMs = 8_000,
): Promise<DeliveryOutcome> {
  const from = /^EventoMotor <([^<>]+)>$/.exec(payload.from);
  if (!isSubmissionId(jobId) || !from || !isMailbox(from[1]) || payload.to.length !== 1
    || !isMailbox(payload.to[0]) || !isMailbox(payload.reply_to) || /[\u0000-\u001f\u007f-\u009f]/.test(payload.subject)) {
    return { result: "permanent", code: "invalid_message" };
  }
  try {
    const response = await request("https://api.resend.com/emails", {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        Authorization: "Bearer " + apiKey,
        "Content-Type": "application/json",
        "User-Agent": "eventomotor-submission-mail/1.0",
        "Idempotency-Key": "eventomotor-submission/" + jobId,
      },
      body: JSON.stringify(payload),
    });
    if (response.status === 429) return {
      result: "retry", code: "provider_rate_limit", delaySeconds: resendDelay(response.headers.get("retry-after")),
    };
    if (response.status >= 500 || response.status === 409 || response.status === 408) {
      return { result: "uncertain", code: "provider_" + response.status };
    }
    if (!response.ok) return { result: "permanent", code: "provider_" + response.status };
    const accepted: { id?: unknown } | null = await response.json().catch(() => null);
    return isSubmissionId(accepted?.id)
      ? { result: "accepted", providerId: accepted.id }
      : { result: "uncertain", code: "invalid_provider_response" };
  } catch (error) {
    return {
      result: "uncertain",
      code: error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")
        ? "provider_timeout" : "provider_unreachable",
    };
  }
}
