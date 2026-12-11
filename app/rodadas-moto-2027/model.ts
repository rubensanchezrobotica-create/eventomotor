import type { EventItem } from "@/types/event";
import { isValidIsoDate, madridIsoDate } from "@/lib/concentrations/motorcycle-event-core";
import { matchesMotorcycleTrackdayOpportunity } from "@/lib/opportunity-pages";

export const formatLabels = {
  RODADA_LIBRE: "Rodada libre",
  TANDAS_POR_NIVEL: "Tandas por nivel",
  OPEN_PIT_LANE: "Open pit lane",
  CURSO_CONDUCCION: "Curso en pista",
  RODADA_Y_CURSO: "Rodada y curso",
} as const;

export type RodadaFormat = keyof typeof formatLabels | "ENTRENAMIENTO_COMPETICION" | "TEST_RESTRINGIDO" | "FORMATO_PENDIENTE";
export type Admission = "MOTO_PROPIA" | "ALQUILER_OPCIONAL" | "VEHICULO_PROPORCIONADO" | "REQUISITOS_PENDIENTES" | "ACCESO_RESTRINGIDO";

export type AuditedRodada = EventItem & {
  format: RodadaFormat;
  admission: Admission;
  audited: boolean;
  circuit: string;
  operator: string;
};

export type Query = Record<string, string | string[] | undefined>;
const PAGE_SIZE = 12;

const normalize = (value: string) => value.trim().normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

function value(params: Query, key: string) {
  const raw = params[key];
  return typeof raw === "string" ? raw.trim() : "";
}

export function buildRodadasCalendar(events: AuditedRodada[], year: number, now: Date, params: Query = {}) {
  const today = madridIsoDate(now);
  const knownIds = new Set<string>();
  const knownSlugs = new Set<string>();
  const calendar = events.filter((event) => {
    const slug = event.slug || event.id;
    if (!event.audited || event.visible !== true || event.country !== "ES"
      || normalize(event.eventStatus || "") !== "confirmed"
      || event.dataQuality === "cancelled" || event.dataQuality === "pending_date"
      || !matchesMotorcycleTrackdayOpportunity(event)
      || (event.admission !== "MOTO_PROPIA" && event.admission !== "ALQUILER_OPCIONAL")
      || !Object.hasOwn(formatLabels, event.format)
      || !event.sourceUrl.startsWith("https://")
      || !isValidIsoDate(event.start) || Number(event.start.slice(0, 4)) !== year
      || !isValidIsoDate(event.end) || event.end < event.start
      || knownIds.has(event.id) || knownSlugs.has(slug)) return false;
    knownIds.add(event.id);
    knownSlugs.add(slug);
    return true;
  }).sort((a, b) => a.start.localeCompare(b.start) || a.title.localeCompare(b.title, "es"));
  const upcoming = calendar.filter((event) => event.end >= today);
  const archive = calendar.filter((event) => event.end < today).reverse();
  const months = [...new Set(upcoming.map((event) => event.start.slice(5, 7)))];
  const circuits = [...new Set(upcoming.map((event) => event.circuit))].sort((a, b) => a.localeCompare(b, "es"));
  const operators = [...new Set(upcoming.map((event) => event.operator))].sort((a, b) => a.localeCompare(b, "es"));
  const formats = [...new Set(upcoming.map((event) => event.format))].sort();
  const readFacet = (key: string, options: readonly string[]) => {
    const input = value(params, key);
    return options.includes(input) ? input : "";
  };
  const query = {
    q: value(params, "q").slice(0, 100),
    mes: readFacet("mes", months),
    circuito: readFacet("circuito", circuits),
    organizador: readFacet("organizador", operators),
    modalidad: readFacet("modalidad", formats),
  };
  const filtered = upcoming.filter((event) => (
    (!query.mes || event.start.slice(5, 7) === query.mes)
    && (!query.circuito || event.circuit === query.circuito)
    && (!query.organizador || event.operator === query.organizador)
    && (!query.modalidad || event.format === query.modalidad)
    && (!query.q || normalize([event.title, event.circuit, event.city, event.province, event.operator].join(" ")).includes(normalize(query.q)))
  ));
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const rawPage = value(params, "pagina");
  const page = /^\d{1,5}$/.test(rawPage) ? Math.min(totalPages, Math.max(1, Number(rawPage))) : 1;
  return { upcoming, archive, months, circuits, operators, formats, query,
    filtered, filteredCount: filtered.length, displayed: filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE), page, totalPages };
}
