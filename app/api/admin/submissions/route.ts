import { createSupabaseServerClient } from "@/lib/supabase";
import type { EventSubmissionRow } from "@/lib/supabase";
import { verifyAdminCredential } from "@/lib/admin-session";
import { eventPublicUrl, isSubmissionId } from "@/lib/submission-notifications/model";
import {
  publishedEventIsReadable,
  scheduleSubmissionMail,
  submissionIntakeEnabled,
  submissionMailSettings,
} from "@/lib/submission-notifications/service.server";

const ADMIN_SUBMISSIONS_SELECT =
  "id,event_name,start_date,end_date,city,province,venue,discipline,vehicle_type,source_url,ticket_url,description,organizer_name,contact_email,contact_phone,poster_url,status,created_at,updated_at";

const ALLOWED_STATUSES = new Set(["pending", "reviewed", "rejected", "imported", "spam"]);

function jsonError(message: string, status: number) {
  return Response.json({ ok: false, error: message }, { status });
}

function validateAdminSecret(request: Request) {
  const adminSecret = process.env.ADMIN_SECRET;

  if (!adminSecret) {
    return {
      ok: false as const,
      status: 500,
      error: "ADMIN_SECRET is not configured. Add ADMIN_SECRET to your environment.",
    };
  }

  if (!verifyAdminCredential(request.headers.get("authorization") ?? "", `Bearer ${adminSecret}`)) {
    return {
      ok: false as const,
      status: 401,
      error: "Unauthorized. Send Authorization: Bearer ADMIN_SECRET.",
    };
  }

  return { ok: true as const };
}

function createAdminClient() {
  const supabase = createSupabaseServerClient();

  if (!supabase) {
    throw new Error(
      "Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.",
    );
  }

  return supabase;
}

export async function GET(request: Request) {
  const auth = validateAdminSecret(request);

  if (!auth.ok) {
    return jsonError(auth.error, auth.status);
  }

  try {
    const supabase = createAdminClient();
    const { data, error } = await supabase
      .from("event_submissions")
      .select(ADMIN_SUBMISSIONS_SELECT)
      .order("created_at", { ascending: false });

    if (error) {
      return jsonError(error.message, 500);
    }

    const dashboard = submissionIntakeEnabled() ? await supabase.rpc("submission_mail_dashboard") : null;
    return Response.json({
      ok: true,
      submissions: (data ?? []) as EventSubmissionRow[],
      loadedAt: Date.now(),
      notifications: dashboard?.data ? { ...dashboard.data, transportReady: Boolean(submissionMailSettings()) } : null,
      notificationsUnavailable: Boolean(dashboard?.error),
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : String(error), 500);
  }
}

export async function PATCH(request: Request) {
  const auth = validateAdminSecret(request);

  if (!auth.ok) {
    return jsonError(auth.error, auth.status);
  }

  try {
    const payload = (await request.json()) as { id?: unknown; status?: unknown; eventId?: unknown; retryNotificationId?: unknown };
    const id = typeof payload.id === "string" ? payload.id.trim() : "";
    const status = typeof payload.status === "string" ? payload.status.trim() : "";

    if (!isSubmissionId(id)) {
      return jsonError("La referencia de solicitud no es válida.", 400);
    }

    if (payload.retryNotificationId !== undefined) {
      if (!submissionIntakeEnabled() || !isSubmissionId(payload.retryNotificationId)) {
        return jsonError("El reintento no está disponible.", 409);
      }
      const { data, error } = await createAdminClient().rpc("submission_mail_retry", {
        p_id: payload.retryNotificationId, p_submission_id: id,
      });
      if (error) return jsonError("No se pudo programar el reintento.", 500);
      if (!data) return jsonError("El envío ya no admite un reintento seguro.", 409);
      scheduleSubmissionMail(id);
      return Response.json({ ok: true });
    }

    if (payload.eventId !== undefined) {
      if (!submissionIntakeEnabled() || status !== "imported" || typeof payload.eventId !== "string"
        || !/^[a-zA-Z0-9_-]{1,250}$/.test(payload.eventId)) {
        return jsonError("Se necesita un evento válido para conciliar la solicitud.", 400);
      }
      const supabase = createAdminClient();
      const { data: event, error: findError } = await supabase.from("events").select("slug,title,start_date,end_date")
        .eq("id", payload.eventId).eq("visible", true).maybeSingle();
      if (findError) return jsonError("No se pudo comprobar el evento publicado.", 500);
      const url = eventPublicUrl(event?.slug ?? null);
      if (!event || !url || !(await publishedEventIsReadable(url, { title: event.title, start: event.start_date, end: event.end_date }))) {
        return jsonError("La ficha y sus datos de evento deben estar disponibles en la URL canónica antes de conciliar.", 409);
      }
      const { error } = await supabase.rpc("submission_mail_reconcile", {
        p_submission_id: id, p_event_id: payload.eventId,
      });
      if (error) return jsonError("No se pudo conciliar el evento y preparar el aviso.", 409);
      scheduleSubmissionMail(id);
      return Response.json({ ok: true, eventUrl: url });
    }

    if (submissionIntakeEnabled() && status === "imported") {
      return jsonError("Para importar, publica el borrador o concilia una ficha pública mediante su ID.", 409);
    }

    if (!ALLOWED_STATUSES.has(status)) {
      return jsonError("Invalid status. Use pending, reviewed, rejected, imported or spam.", 400);
    }

    const supabase = createAdminClient();
    const { data, error } = await supabase
      .from("event_submissions")
      .update({ status })
      .eq("id", id)
      .select(ADMIN_SUBMISSIONS_SELECT)
      .single();

    if (error) {
      return jsonError(error.message, 500);
    }

    return Response.json({
      ok: true,
      submission: data as EventSubmissionRow,
    });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : String(error), 500);
  }
}
