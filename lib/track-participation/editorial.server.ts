import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { matchesCarTrackdayOpportunity, matchesMotorcycleTrackdayOpportunity } from "@/lib/opportunity-pages";
import { createSupabaseServerClient, mapEventRowToEventItem, type Database, type EventRow } from "@/lib/supabase";
import type { EventItem } from "@/types/event";

export type TrackFamily = "car" | "motorcycle";
const eligibleActivities = ["OPEN_SESSIONS", "OPEN_PIT_LANE", "LEVEL_SESSIONS", "RIDING_COURSE", "SESSIONS_AND_COURSE"] as const;
type Activity = (typeof eligibleActivities)[number];
type Admission = "OWN_VEHICLE" | "OWN_OR_RENTAL";
type Entry = { event: EventItem; activity: Activity; admission: Admission };
type CatalogRow = {
  event_id: string;
  family: TrackFamily;
  start_date: string;
  activity_type: Activity;
  admission_type: Admission;
  event: EventRow;
};
type ReaderDatabase = {
  public: Omit<Database["public"], "Views"> & {
    Views: Database["public"]["Views"] & {
      eligible_track_events: { Row: CatalogRow; Relationships: [] };
    };
  };
};

export async function loadTrackCatalog(family: TrackFamily, year: number): Promise<Entry[]> {
  const db = createSupabaseServerClient() as SupabaseClient<ReaderDatabase> | null;
  if (!db) throw new Error("Track catalogue credentials unavailable");
  const pageSize = 500;
  const signal = AbortSignal.timeout(6000);
  const entries: Entry[] = [];
  let cursor: string | undefined;
  try {
    while (true) {
      let query = db.from("eligible_track_events")
        .select("event_id,family,start_date,activity_type,admission_type,event", { count: "exact" })
        .eq("family", family)
        .gte("start_date", year + "-01-01")
        .lt("start_date", (year + 1) + "-01-01")
        .order("event_id", { ascending: true })
        .limit(pageSize)
        .abortSignal(signal);
      if (cursor) query = query.gt("event_id", cursor);
      const { data, error, count } = await query;
      if (error || !Array.isArray(data) || count === null || data.length !== Math.min(count, pageSize)) {
        throw new Error("Editorial query failed or returned an incomplete page");
      }
      for (const row of data) {
        if (!row?.event || !row.event_id || typeof row.event.title !== "string" || typeof row.start_date !== "string"
          || row.family !== family || row.event.id !== row.event_id
          || row.event.start_date !== row.start_date || Number(row.start_date.slice(0, 4)) !== year
          || row.event.visible !== true || row.event.country?.trim().toUpperCase() !== "ES"
          || row.event.event_status?.trim().toLowerCase() !== "confirmed"
          || row.event.data_quality === "cancelled" || row.event.data_quality === "pending_date"
          || row.event.vehicle_type?.trim().toLowerCase() !== (family === "car" ? "coche" : "moto")
          || !eligibleActivities.includes(row.activity_type)
          || (row.admission_type !== "OWN_VEHICLE" && row.admission_type !== "OWN_OR_RENTAL")) {
          throw new Error("Editorial query returned an invalid row");
        }

        const event = mapEventRowToEventItem(row.event);
        const matches = family === "car" ? matchesCarTrackdayOpportunity(event) : matchesMotorcycleTrackdayOpportunity(event);
        if (matches) entries.push({ event, activity: row.activity_type, admission: row.admission_type });
      }
      if (count <= pageSize) return entries;
      const last = data.at(-1)?.event_id;
      if (!last || last === cursor) throw new Error("Editorial cursor did not advance");
      cursor = last;
    }
  } catch {
    console.error("[track-participation] catalogue unavailable", family, year);
    throw new Error("Track catalogue temporarily unavailable");
  }
}

export const motorcycleFormats = {
  OPEN_SESSIONS: "RODADA_LIBRE",
  OPEN_PIT_LANE: "OPEN_PIT_LANE",
  LEVEL_SESSIONS: "TANDAS_POR_NIVEL",
  RIDING_COURSE: "CURSO_CONDUCCION",
  SESSIONS_AND_COURSE: "RODADA_Y_CURSO",
} as const satisfies Record<Activity, string>;

const circuitAliases: Record<string, string> = {
  "Circuito de Monteblanco": "Circuito Monteblanco",
  "Circuito Costa de Almería": "Circuito de Almería",
  "Circuito de Jerez": "Circuito de Jerez–Ángel Nieto",
  "Circuito de Jerez — Ángel Nieto": "Circuito de Jerez–Ángel Nieto",
  "Circuito de Jerez - Ángel Nieto": "Circuito de Jerez–Ángel Nieto",
  "Circuito Andalucía": "Andalucía Circuit",
  "Circuit Alcarràs": "Circuit d’Alcarràs",
  "Circuit d'Alcarràs": "Circuit d’Alcarràs",
  "Circuito de velocidad de MotorLand Aragón": "MotorLand Aragón",
  "MotorLand Aragón, circuito de velocidad": "MotorLand Aragón",
  "Sevilla Circuit": "Circuito de Sevilla",
};

const operatorAliases: Record<string, string> = {
  "HPS Racing / MotoRacingSchool": "MotoRacingSchool",
  "SJS Racing AS": "SJS Racing",
  "Circuitfun / VZW RMD": "Circuitfun",
  "Focused Events / RCMS.SL": "Focused Events",
  "Actionbike × Bikes4Life": "Actionbike",
};

export function motorcycleDisplayNames(event: EventItem) {
  const organizer = event.organizerName || event.source;
  return { circuit: circuitAliases[event.venue] ?? event.venue, operator: operatorAliases[organizer] ?? organizer };
}
