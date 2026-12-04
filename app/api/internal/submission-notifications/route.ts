import { verifyAdminCredential } from "@/lib/admin-session";
import { processSubmissionMail } from "@/lib/submission-notifications/service.server";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const supplied = request.headers.get("authorization") ?? "";
  if (!secret || !verifyAdminCredential(supplied, "Bearer " + secret)) {
    return Response.json({ ok: false }, { status: 401 });
  }
  try {
    const result = await processSubmissionMail({ limit: 3 });
    return Response.json({ ok: result.ready, attempted: result.attempted }, { status: result.ready ? 200 : 503 });
  } catch {
    console.error("Event submission scheduled notifications could not complete.");
    return Response.json({ ok: false }, { status: 503 });
  }
}
