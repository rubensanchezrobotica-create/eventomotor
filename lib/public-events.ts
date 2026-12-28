import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { getVehicleType } from "@/lib/event-classification";
import { createSupabaseServerClient, mapEventRowToEventItem } from "@/lib/supabase";
import type { Database, EventRow } from "@/lib/supabase";
import { FALLBACK_EVENTS } from "@/lib/fallback-events";
import { createEventSlug } from "@/lib/slug";
import { resolveFeaturedStatus } from "@/lib/temporary-featured-events";
import type { EventItem } from "@/types/event";
import { createCachedPublicCatalog } from "@/lib/public-catalog-cache.server";
import type { PublicCatalogResult, PublicCatalogSnapshot } from "@/lib/public-catalog-resilience";

const HOME_EVENT_SELECT = [
  "id",
  "slug",
  "title",
  "championship",
  "discipline",
  "start_date",
  "end_date",
  "venue",
  "city",
  "province",
  "region",
  "source",
  "source_url",
  "ticket_url",
  "tags",
  "vehicle_type",
  "event_status",
  "featured",
  "latitude",
  "longitude",
].join(",");

type HomeEventRow = Pick<
  EventRow,
  | "id"
  | "slug"
  | "title"
  | "championship"
  | "discipline"
  | "start_date"
  | "end_date"
  | "venue"
  | "city"
  | "province"
  | "region"
  | "source"
  | "source_url"
  | "ticket_url"
  | "tags"
  | "vehicle_type"
  | "event_status"
  | "featured"
  | "latitude"
  | "longitude"
>;

function projectHomeEvent(event: EventItem): EventItem {
  const vehicleType = getVehicleType(event);

  return {
    id: event.id,
    slug: event.slug || createEventSlug(event.title, event.start),
    title: event.title,
    championship: event.championship,
    discipline: event.discipline,
    start: event.start,
    end: event.end,
    venue: event.venue,
    city: event.city,
    province: event.province,
    region: event.region,
    level: event.level,
    source: event.source,
    sourceUrl: event.sourceUrl,
    ticketUrl: event.ticketUrl,
    latitude: event.latitude ?? null,
    longitude: event.longitude ?? null,
    tags: event.tags,
    vehicleType,
    vehicle_type: vehicleType,
    featured: event.featured,
  };
}

function mapHomeEventRow(row: HomeEventRow): EventItem {
  const vehicleType = getVehicleType({
    title: row.title,
    championship: row.championship,
    discipline: row.discipline,
    source: row.source,
    tags: row.tags,
    vehicle_type: row.vehicle_type,
  });

  return {
    id: row.id,
    slug: row.slug || createEventSlug(row.title, row.start_date),
    title: row.title,
    championship: row.championship || row.discipline || "Motociclismo",
    discipline: row.discipline || "Motociclismo",
    start: row.start_date,
    end: row.end_date || row.start_date,
    venue: row.venue || "Por confirmar",
    city: row.city || "Por confirmar",
    province: row.province || "Por confirmar",
    region: row.region || row.province || "Por confirmar",
    level: "Publicado",
    source: row.source || "Supabase",
    sourceUrl: row.source_url || "",
    ticketUrl: row.ticket_url || "",
    latitude: row.latitude ?? null,
    longitude: row.longitude ?? null,
    tags: row.tags?.length ? row.tags : [row.discipline || "Motociclismo"],
    vehicleType,
    vehicle_type: vehicleType,
    featured: resolveFeaturedStatus(row.slug, row.featured),
  };
}

export function isPublicAttendanceEvent(event: {
  visible?: boolean | null;
  event_status?: string | null;
  eventStatus?: string | null;
}) {
  const status = event.event_status ?? event.eventStatus;
  return event.visible !== false && status?.trim().toLowerCase() !== "cancelled";
}

function fallbackVisibleEvents(): EventItem[] {
  return FALLBACK_EVENTS.filter(isPublicAttendanceEvent).map((event) => ({
    ...event,
    slug: event.slug || createEventSlug(event.title, event.start),
  }));
}

export const VISIBLE_EVENTS_PAGE_SIZE = 500;
export const PUBLIC_CATALOG_READ_TIMEOUT_MS = 10_000;

type PaginatedRowsResult<Row> = {
  data: Row[] | null;
  error: unknown;
};

type PageLoader<Row> = (
  from: number,
  to: number,
) => PromiseLike<PaginatedRowsResult<Row>>;

export async function collectPaginatedRows<Row>(
  loadPage: PageLoader<Row>,
  pageSize = VISIBLE_EVENTS_PAGE_SIZE,
): Promise<PaginatedRowsResult<Row>> {
  const rows: Row[] = [];

  for (let from = 0; ; from += pageSize) {
    const page = await loadPage(from, from + pageSize - 1);

    if (page.error || !page.data) {
      return { data: null, error: page.error };
    }

    rows.push(...page.data);

    if (page.data.length < pageSize) {
      return { data: rows, error: null };
    }
  }
}

export function fetchAllVisibleEventRows(
  supabase: SupabaseClient<Database>,
) {
  // One bounded attempt per page; the catalogue cache owns the retry policy.
  const signal = AbortSignal.timeout(PUBLIC_CATALOG_READ_TIMEOUT_MS);
  return collectPaginatedRows<EventRow>((from, to) => supabase
    .from("events")
    .select("*")
    .eq("visible", true)
    .order("start_date", { ascending: true })
    .order("id", { ascending: true })
    .range(from, to)
    .abortSignal(signal)
    .retry(false));
}

async function loadPublicCatalogSnapshot(): Promise<PublicCatalogSnapshot> {
  const supabase = createSupabaseServerClient();
  if (!supabase) throw new Error("Supabase is not configured for the strict visible-events loader.");
  const { data, error } = await fetchAllVisibleEventRows(supabase);
  if (error || !data) throw new Error("Supabase visible-events query failed.");
  if (!data.length) throw new Error("Supabase visible-events query returned an unexpected empty result.");
  return {
    capturedAt: new Date().toISOString(),
    updatedAt: data.reduce((latest, row) => row.updated_at > latest ? row.updated_at : latest, data[0].updated_at),
    events: data.filter(isPublicAttendanceEvent).map(mapEventRowToEventItem),
  };
}

let cachedCatalog: ReturnType<typeof createCachedPublicCatalog> | undefined;
function productionCatalogEnabled() {
  return process.env.NODE_ENV === "production" && Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

export async function getVisibleEventsWithStatus(): Promise<PublicCatalogResult> {
  if (productionCatalogEnabled()) {
    cachedCatalog ??= createCachedPublicCatalog(loadPublicCatalogSnapshot);
    return cachedCatalog();
  }
  try {
    return { ...await loadPublicCatalogSnapshot(), status: "fresh" };
  } catch {
    // Preserve fixture/dev behavior without seeding live cache with demo rows.
    return { events: fallbackVisibleEvents(), capturedAt: "", updatedAt: new Date().toISOString(), status: "unavailable" };
  }
}

export async function getVisibleEvents() {
  return (await getVisibleEventsWithStatus()).events;
}

export async function getVisibleEventsStrict() {
  return (await loadPublicCatalogSnapshot()).events;
}

export async function getHomeVisibleEvents() {
  const fallbackEvents = fallbackVisibleEvents().map(projectHomeEvent);
  const supabase = createSupabaseServerClient();

  if (!supabase) {
    return fallbackEvents;
  }

  const { data, error } = await collectPaginatedRows<HomeEventRow>(async (from, to) => {
    const page = await supabase
      .from("events")
      .select(HOME_EVENT_SELECT)
      .eq("visible", true)
      .order("start_date", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to);

    return {
      data: page.data as unknown as HomeEventRow[] | null,
      error: page.error,
    };
  });

  if (error || !data) {
    return fallbackEvents;
  }

  if (!data.length) return fallbackEvents;

  return (data as unknown as HomeEventRow[])
    .filter(isPublicAttendanceEvent)
    .map(mapHomeEventRow);
}
