import type { EventItem } from "@/types/event";
import { madridIsoDate, isValidIsoDate } from "@/lib/concentrations/motorcycle-event-core";

export type Trackday = EventItem & { access: "coche-propio" | "propio-o-alquiler" | "experiencia" | "testing" | "pendiente" };
export type Params = Record<string, string | string[] | undefined>;

export function normalize(value: string) {
  return value.trim().normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("es");
}

function param(params: Params, key: string) {
  return typeof params[key] === "string" ? params[key].trim() : "";
}

export function buildTrackdaysCalendar(events: Trackday[], year: number, now: Date, params: Params) {
  const today = madridIsoDate(now);
  const seenIds = new Set<string>();
  const seenSlugs = new Set<string>();
  const entries = events.filter((event) => {
    const slug = event.slug || event.id;
    if (!event.visible || event.eventStatus !== "confirmed" || event.dataQuality === "cancelled"
      || event.vehicleType !== "coche" || event.country !== "ES" || !event.sourceUrl
      || (event.access !== "coche-propio" && event.access !== "propio-o-alquiler")
      || !isValidIsoDate(event.start) || Number(event.start.slice(0, 4)) !== year
      || !isValidIsoDate(event.end) || event.end < event.start
      || seenIds.has(event.id) || seenSlugs.has(slug)) return false;
    seenIds.add(event.id);
    seenSlugs.add(slug);
    return true;
  }).sort((a, b) => a.start.localeCompare(b.start) || a.title.localeCompare(b.title, "es"));
  const upcoming = entries.filter((event) => event.end >= today);
  const archive = entries.filter((event) => event.end < today).reverse();
  const months = [...new Set(upcoming.map((event) => event.start.slice(5, 7)))];
  const circuits = [...new Set(upcoming.map((event) => event.venue))].sort((a, b) => a.localeCompare(b, "es"));
  const provinces = [...new Set(upcoming.map((event) => event.province))].sort((a, b) => a.localeCompare(b, "es"));
  const monthParam = param(params, "mes");
  const circuitParam = param(params, "circuito");
  const query = { text: param(params, "q").slice(0, 100), month: months.includes(monthParam) ? monthParam : "", circuit: circuits.includes(circuitParam) ? circuitParam : "" };
  const filtered = upcoming.filter((event) => (
    (!query.month || event.start.slice(5, 7) === query.month)
    && (!query.circuit || event.venue === query.circuit)
    && (!query.text || normalize([event.title, event.venue, event.city, event.province, event.source].join(" ")).includes(normalize(query.text)))
  ));
  const pageSize = 12;
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const pageParam = param(params, "pagina");
  const page = /^\d{1,5}$/.test(pageParam) ? Math.min(totalPages, Math.max(1, Number(pageParam))) : 1;
  return { upcoming, archive, months, circuits, provinces, query, filtered,
    displayed: filtered.slice((page - 1) * pageSize, page * pageSize), page, totalPages };
}
