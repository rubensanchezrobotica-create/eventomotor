export type NotificationKind = "admin_received" | "organizer_received" | "organizer_published" | "admin_reminder";
export type NotificationState =
  | "queued" | "processing" | "retry" | "accepted" | "delivered"
  | "delivery_failed" | "failed" | "attention" | "cancelled";

export type NotificationSummary = {
  id: string;
  submission_id: string;
  kind: NotificationKind;
  state: NotificationState;
  attempts: number;
  public_checks: number;
  last_public_check_at: string | null;
  last_attempt_at: string | null;
  last_error: string | null;
  can_retry: boolean;
};

export type NotificationDashboard = {
  jobs: NotificationSummary[];
  overdue: string[];
  transportReady: boolean;
  lastScheduledRun: string | null;
};

export type NotificationJob = {
  id: string;
  kind: NotificationKind;
  attempts: number;
  lease: string;
  submission_id: string;
  contact_email: string;
  name: string;
  starts: string | null;
  ends: string | null;
  city: string | null;
  province: string | null;
  venue: string | null;
  discipline: string | null;
  organizer: string | null;
  source: string;
  poster: string | null;
  event_slug: string | null;
  event_title: string | null;
  event_start: string | null;
  event_end: string | null;
  event_city: string | null;
  event_province: string | null;
};

export const EVENTOMOTOR_ORIGIN = "https://www.eventomotor.com";

export function isMailbox(value: string) {
  return value.length <= 220 && /^[a-z0-9.!#$%&'*+/=?^_{}|~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(value);
}

export function isSubmissionId(value: unknown): value is string {
  return typeof value === "string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);
}

export function eventPublicUrl(slug: string | null) {
  return slug && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) ? EVENTOMOTOR_ORIGIN + "/evento/" + slug : null;
}
