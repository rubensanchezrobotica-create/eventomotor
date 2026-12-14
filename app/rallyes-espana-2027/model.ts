import type { EventItem } from "@/types/event";
import { isValidIsoDate, madridIsoDate } from "@/lib/concentrations/motorcycle-event-core";
import { matchesCompetitiveAutomotiveRallyOpportunity } from "@/lib/opportunity-pages";
import { RALLYES_2027_PATH, rallyes2027Published } from "@/lib/rallyes-2027";
import { absoluteMetadataTitle, SITE_URL } from "@/lib/seo";
import { normalizeSeoText } from "@/lib/seo-taxonomy";
import { hoznayoExhibitionId, rallyes2027DocumentaryHolds } from "./editorial";

export const rallyesYear = 2027;
export const rallyesTitle = "Rallyes en España 2027";
export const rallyesDescription = "Calendario de rallyes, rallysprints, subidas de montaña, regularidad y rallyes de tierra en España 2027. Consulta fechas, provincias y fuentes oficiales.";

const primarySourceTypes = new Set(["organizer", "federation", "institution"]);
const factualStatus = /(?:fechas? (?:aun )?(?:provisional(?:es)?|por confirmar)|pendiente(?:s)? de (?:aprobacion|confirmacion)|calendario provisional|borrador (?:de calendario|del calendario|federativo))/u;

export type RallySearchParams = Record<string, string | string[] | undefined>;
export type RallyDateStatus = "confirmed" | "tentative";
export type RallyEntry = EventItem & { dateStatus: RallyDateStatus };

export function rallyPublication(event: EventItem, year: number) {
  if (
    !event.visible || event.country !== "ES" || event.dataQuality === "cancelled" ||
    event.dataQuality === "draft" || event.dataQuality === "pending_date" ||
    !isValidIsoDate(event.start) || !isValidIsoDate(event.end) ||
    !event.start.startsWith(year + "-") || event.end < event.start ||
    !matchesCompetitiveAutomotiveRallyOpportunity(event)
  ) return "excluded";

  if (rallyes2027DocumentaryHolds.has(event.id)) return "hold";

  const status = event.eventStatus;
  if (status !== "confirmed" && status !== "tentative") return "excluded";

  if (!primarySourceTypes.has(event.sourceType ?? "") ||
      ![event.sourceUrl, event.officialUrl].some(isPrimaryLink)) return "hold";

  if (event.id === hoznayoExhibitionId) return "exhibition";
  if (status === "tentative") return status;

  const evidence = normalizeSeoText([event.shortDescription, event.longDescription].filter(Boolean).join(" "));
  const provisionalDocument = /provisional|borrador/i.test(event.sourceUrl);
  return factualStatus.test(evidence) || provisionalDocument ? "hold" : status;
}

function isPrimaryLink(value: string | undefined) {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password;
  } catch {
    return false;
  }
}

function optionValues(events: readonly RallyEntry[], key: "province" | "discipline") {
  return [...new Set(events.map(event => event[key]).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, "es"));
}

function param(params: RallySearchParams, key: string) {
  const value = params[key];
  return typeof value === "string" ? value.trim() : "";
}

export function buildRallyCalendar(events: readonly EventItem[], year: number, now: Date, params: RallySearchParams) {
  const seenIds = new Set<string>();
  const seenSlugs = new Set<string>();
  const entries: RallyEntry[] = [];
  const exhibitions: EventItem[] = [];
  const sorted = [...events].sort((a, b) =>
    a.start.localeCompare(b.start) || a.title.localeCompare(b.title, "es") || a.id.localeCompare(b.id)
  );

  for (const event of sorted) {
    const dateStatus = rallyPublication(event, year);
    if (dateStatus === "excluded" || dateStatus === "hold") continue;

    const slug = event.slug || event.id;
    if (seenIds.has(event.id) || seenSlugs.has(slug)) continue;
    seenIds.add(event.id);
    seenSlugs.add(slug);

    if (dateStatus === "exhibition") exhibitions.push(event);
    else entries.push({ ...event, dateStatus });
  }

  const today = madridIsoDate(now);
  const upcoming = entries.filter(event => event.end >= today);
  const archive = entries.filter(event => event.end < today).reverse();
  const period = param(params, "periodo") === "archivo" ? "archivo" : "";
  const periodEntries = period === "archivo" ? archive : upcoming;
  const months = [...new Set(periodEntries.map(event => event.start.slice(5, 7)))].sort();
  const provinces = optionValues(periodEntries, "province");
  const modalities = optionValues(periodEntries, "discipline");
  const month = param(params, "mes");
  const province = param(params, "provincia");
  const modality = param(params, "modalidad");
  const dateStatus = param(params, "estado");
  const query = {
    text: param(params, "q").slice(0, 100),
    month: /^(0[1-9]|1[0-2])$/.test(month) ? month : "",
    province: provinces.includes(province) ? province : "",
    modality: modalities.includes(modality) ? modality : "",
    dateStatus: dateStatus === "confirmed" || dateStatus === "tentative" ? dateStatus : "",
    period,
  };
  const search = normalizeSeoText(query.text);
  const filtered = periodEntries.filter(event =>
    (!query.month || event.start.slice(5, 7) === query.month) &&
    (!query.province || event.province === query.province) &&
    (!query.modality || event.discipline === query.modality) &&
    (!query.dateStatus || event.dateStatus === query.dateStatus) &&
    (!search || normalizeSeoText([event.title, event.city, event.province, event.championship, event.venue].join(" ")).includes(search))
  );
  const pageSize = 12;
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const pageParam = param(params, "pagina");
  const page = /^\d{1,5}$/.test(pageParam) ? Math.min(totalPages, Math.max(1, Number(pageParam))) : 1;

  return {
    entries, upcoming, archive, exhibitions, months, provinces, modalities, query, filtered,
    confirmedCount: entries.filter(event => event.dateStatus === "confirmed").length,
    tentativeCount: entries.filter(event => event.dateStatus === "tentative").length,
    displayed: filtered.slice((page - 1) * pageSize, page * pageSize),
    page, totalPages,
  };
}

export type RallyCalendarQuery = ReturnType<typeof buildRallyCalendar>["query"];

export function rallyCalendarHref(query: Partial<RallyCalendarQuery>, page = 1) {
  const params = new URLSearchParams();
  if (query.text) params.set("q", query.text);
  if (query.month) params.set("mes", query.month);
  if (query.province) params.set("provincia", query.province);
  if (query.modality) params.set("modalidad", query.modality);
  if (query.dateStatus) params.set("estado", query.dateStatus);
  if (query.period) params.set("periodo", query.period);
  if (page > 1) params.set("pagina", String(page));
  return RALLYES_2027_PATH + (params.size ? "?" + params.toString() : "") + "#eventos";
}

export function rallyes2027Metadata(params: RallySearchParams, environment?: string) {
  const published = rallyes2027Published(environment);
  const hasFilters = ["q", "mes", "provincia", "modalidad", "estado", "periodo", "pagina"]
    .some(key => params[key] !== undefined);
  return {
    title: absoluteMetadataTitle(`${rallyesTitle} | Calendario de rallyes | EventoMotor`),
    description: rallyesDescription,
    alternates: { canonical: SITE_URL + RALLYES_2027_PATH },
    robots: { index: published && !hasFilters, follow: published },
  };
}

export function rallyes2027StructuredData(displayed: readonly RallyEntry[]) {
  const url = SITE_URL + RALLYES_2027_PATH;
  const collection = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: rallyesTitle,
    description: rallyesDescription,
    url,
  };
  const itemList = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: rallyesTitle,
    itemListElement: displayed.map((event, index) => ({
      "@type": "ListItem",
      position: index + 1,
      url: SITE_URL + "/evento/" + (event.slug || event.id),
      name: event.title,
    })),
  };

  return [collection, itemList] as const;
}
