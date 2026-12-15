import type { EventItem } from "@/types/event";
import { isValidIsoDate, madridIsoDate } from "@/lib/concentrations/motorcycle-event-core";
import { normalizeSeoText } from "@/lib/seo-taxonomy";
import { FERIAS_2027_PATH, ferias2027Published } from "@/lib/ferias-2027";
import { SITE_URL, absoluteMetadataTitle } from "@/lib/seo";
import { auditedFairs, heldOrExcludedFairIds, type FairAccess, type FairSubtype } from "./editorial";

export const fairYear = 2027;
export const fairTitle = "Ferias del motor en España 2027";
export const fairDescription = "Calendario de ferias del motor en España 2027. Consulta fechas, recintos y fuentes oficiales de salones del automóvil, clásicos, motos y vehículo de ocasión.";

export type FairSearchParams = Record<string, string | string[] | undefined>;
type FairStatus = "confirmed" | "tentative";
type FairWindow = {
  event: EventItem;
  edition: string;
  status: FairStatus;
  subtype: FairSubtype;
  facets: readonly FairSubtype[];
  access: readonly FairAccess[];
  visitNote?: string;
};
type FairEdition = { window: FairWindow; additionalWindows: FairWindow[] };

export const fairsPageSize = 12;
const fairSourceTypes = new Set(["organizer", "official", "institution", "institutional", "federation"]);
const fairDisciplines = new Set(["feria", "ferias", "salon del automovil", "salon de la moto"]);
const subtypePatterns: ReadonlyArray<[FairSubtype, RegExp]> = [
  ["Vehículo de ocasión", /\b(?:vehiculos? de ocasion|coches? de ocasion|seminuevos?)\b/u],
  ["Caravaning y vehículos camper", /\b(?:caravaning|autocaravanas?|camper|overland)\b/u],
  ["Vehículos industriales y especiales", /\b(?:vehiculos? industriales?|autocares?|autobuses?|vehiculos? especiales?)\b/u],
  ["Aftermarket", /\b(?:aftermarket|motortec|posventa|recambios)\b/u],
  ["Clásicos y recambios", /\b(?:clasicos?|vehiculos? historicos?|retroauto|autoretro|automobilia)\b/u],
  ["Motocicletas", /\b(?:motos?|motocicletas?|expomoto)\b/u],
  ["Tuning", /\b(?:tuning|personalizacion de vehiculos)\b/u],
  ["Salón del automóvil", /\b(?:automovil|automoviles|automocion|coches?|automobile|motor show)\b/u],
];

function hasOfficialUrl(event: EventItem) {
  return [event.sourceUrl, event.officialUrl].some(value => {
    if (!value) return false;
    try {
      const url = new URL(value);
      return url.protocol === "https:" && !url.username && !url.password;
    } catch {
      return false;
    }
  });
}

function fairWindow(event: EventItem): FairWindow | null {
  const status = event.eventStatus;
  if (!event.visible || event.country !== "ES" || !event.slug || !event.city || !event.province ||
      !isValidIsoDate(event.start) || !isValidIsoDate(event.end) ||
      !event.start.startsWith(fairYear + "-") || event.end < event.start ||
      event.dataQuality === "draft" || event.dataQuality === "cancelled" || event.dataQuality === "pending_date" ||
      (status !== "confirmed" && status !== "tentative") || heldOrExcludedFairIds.has(event.id)) return null;

  const review = auditedFairs.get(event.id);
  if (review) {
    if (event.slug !== review.slug || event.start !== review.start || event.end !== review.end || status !== "confirmed") return null;
    return {
      event, status, edition: review.edition ?? event.id, subtype: review.subtype,
      facets: review.facets ?? [], access: review.access ?? [], visitNote: review.visitNote,
    };
  }

  if (event.needsReview !== false || (event.dataQuality !== "reviewed" && event.dataQuality !== "published") ||
      !event.verifiedAt || !fairDisciplines.has(normalizeSeoText(event.discipline).trim()) ||
      !fairSourceTypes.has(event.sourceType ?? "") || !hasOfficialUrl(event)) return null;
  const name = normalizeSeoText(event.title);
  if (!/\b(?:feria|salon|expo|exposicion|muestra|motor show)\b/u.test(name) ||
      /\b(?:concentracion|rallye?|carrera|quedada|ruta|competicion)\b/u.test(name)) return null;
  const subtype = subtypePatterns.find(([, pattern]) => pattern.test(name))?.[0];
  return subtype ? { event, status, edition: event.id, subtype, facets: [], access: [] } : null;
}

function param(params: FairSearchParams, name: string) {
  return typeof params[name] === "string" ? params[name].trim() : "";
}

function groupEditions(windows: readonly FairWindow[]): FairEdition[] {
  const editions = new Map<string, FairEdition>();
  for (const window of windows) {
    const edition = editions.get(window.edition);
    if (edition) edition.additionalWindows.push(window);
    else editions.set(window.edition, { window, additionalWindows: [] });
  }
  return [...editions.values()];
}

const sortedOptions = (values: Iterable<string>) =>
  [...new Set(values)].sort((a, b) => a.localeCompare(b, "es"));

export function buildFairsCalendar(events: readonly EventItem[], now: Date, params: FairSearchParams) {
  const order = [...events].sort((a, b) =>
    a.start.localeCompare(b.start) || a.title.localeCompare(b.title, "es") || a.id.localeCompare(b.id)
  );
  const slugs = new Set<string>();
  const identities = new Set<string>();
  const windows: FairWindow[] = [];
  for (const event of order) {
    const window = fairWindow(event);
    if (!window) continue;
    const slug = event.slug ?? event.id;
    const identity = normalizeSeoText([event.title, event.city, event.start, event.end].join(" "));
    if (slugs.has(slug) || identities.has(identity)) continue;
    slugs.add(slug);
    identities.add(identity);
    windows.push(window);
  }

  const today = madridIsoDate(now);
  const upcoming = windows.filter(({ event }) => event.end >= today);
  const archive = windows.filter(({ event }) => event.end < today).reverse();
  const period = param(params, "periodo") === "archivo" ? "archivo" : "";
  const periodWindows = period === "archivo" ? archive : upcoming;
  const months = [...new Set(periodWindows.map(({ event }) => event.start.slice(5, 7)))].sort();
  const provinces = sortedOptions(periodWindows.map(({ event }) => event.province));
  const subtypes = sortedOptions(periodWindows.flatMap(({ subtype, facets }) => [subtype, ...facets]));
  const accesses = sortedOptions(periodWindows.flatMap(({ access }) => access));
  const query = {
    q: param(params, "q").slice(0, 100),
    mes: months.includes(param(params, "mes")) ? param(params, "mes") : "",
    provincia: provinces.includes(param(params, "provincia")) ? param(params, "provincia") : "",
    tipo: subtypes.includes(param(params, "tipo")) ? param(params, "tipo") : "",
    acceso: accesses.includes(param(params, "acceso")) ? param(params, "acceso") : "",
    estado: /^(confirmed|tentative)$/.test(param(params, "estado")) ? param(params, "estado") : "",
    periodo: period,
  };
  const search = normalizeSeoText(query.q).trim();
  const filtered = groupEditions(periodWindows.filter(({ event, status, subtype, access, facets }) =>
    (!query.mes || event.start.slice(5, 7) === query.mes) &&
    (!query.provincia || event.province === query.provincia) &&
    (!query.tipo || [subtype, ...facets].some(type => type === query.tipo)) &&
    (!query.acceso || access.some(value => value === query.acceso)) &&
    (!query.estado || status === query.estado) &&
    (!search || normalizeSeoText([event.title, event.city, event.province, event.venue, subtype, ...facets].join(" ")).includes(search))
  ));
  const totalPages = Math.max(1, Math.ceil(filtered.length / fairsPageSize));
  const requestedPage = param(params, "pagina");
  const page = /^\d{1,5}$/.test(requestedPage) ? Math.min(totalPages, Math.max(1, Number(requestedPage))) : 1;
  return {
    query, months, provinces, subtypes, accesses, filtered, page, totalPages,
    archiveCount: groupEditions(archive).length,
    monthCounts: new Map(months.map(month => [month, groupEditions(periodWindows.filter(({ event }) => event.start.slice(5, 7) === month)).length])),
    displayed: filtered.slice((page - 1) * fairsPageSize, page * fairsPageSize),
  };
}

export function fairCalendarHref(query: Partial<ReturnType<typeof buildFairsCalendar>["query"]>, page = 1) {
  const params = new URLSearchParams(Object.entries(query).filter(([, value]) => value !== ""));
  if (page > 1) params.set("pagina", String(page));
  return FERIAS_2027_PATH + (params.size ? "?" + params.toString() : "") + "#eventos";
}

export function ferias2027Metadata(params: FairSearchParams, environment?: string) {
  const published = ferias2027Published(environment);
  const hasFilters = ["q", "mes", "provincia", "tipo", "acceso", "estado", "periodo", "pagina"]
    .some(key => params[key] !== undefined);
  return {
    title: absoluteMetadataTitle(fairTitle + " | Calendario de salones | EventoMotor"),
    description: fairDescription,
    alternates: { canonical: SITE_URL + FERIAS_2027_PATH },
    robots: { index: published && !hasFilters, follow: published },
  };
}

export function fairsStructuredData(displayed: readonly FairEdition[]) {
  return [
    { "@context": "https://schema.org", "@type": "CollectionPage", name: fairTitle, description: fairDescription, url: SITE_URL + FERIAS_2027_PATH },
    {
      "@context": "https://schema.org",
      "@type": "ItemList",
      name: fairTitle,
      itemListElement: displayed.map(({ window: { event } }, index) => ({
        "@type": "ListItem", position: index + 1, url: SITE_URL + "/evento/" + event.slug, name: event.title,
      })),
    },
  ] as const;
}
