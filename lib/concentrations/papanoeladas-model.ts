import {
  effectiveMotorcycleEventEnd,
  isMotorcycleEventForYear,
  isValidIsoDate,
  madridIsoDate,
} from "@/lib/concentrations/motorcycle-event-core";
import { normalizeSeoText } from "@/lib/seo-taxonomy";
import type { EventItem } from "@/types/event";

const SEASON_YEAR = 2026;
const DIRECT_TOPIC = /\b(?:papanoelad[ao]s?|papa\s*noelad[ao]s?|motonoelad[ao]s?|papa\s*noel\s*moter[ao]s?)\b/;
const CHRISTMAS_TOPIC = /\b(?:navidad|naviden[ao]s?|nadal|christmas)\b/;
const TOY_RUN = /\btoy\s*run\b/;
const ALLOWED_DISCIPLINES = new Set(["concentracion", "concentraciones", "rutas", "ruta", "encuentro", "quedada"]);
const ALLOWED_SOURCES = new Set(["organizer", "organizador", "municipal", "municipality", "ayuntamiento", "federation", "federacion"]);

function normalized(value: string | null | undefined) {
  return normalizeSeoText(value || "").replace(/[^a-z0-9]+/g, " ").trim();
}

function hasDirectTopic(event: EventItem) {
  return [event.title, event.championship, ...event.tags]
    .some((value) => DIRECT_TOPIC.test(normalized(value)));
}

export function isPapanoeladaEvent(event: EventItem) {
  if (!isMotorcycleEventForYear(event, SEASON_YEAR)) return false;
  if (normalized(event.country) !== "es") return false;
  if (!event.start.startsWith("2026-12-")) return false;
  if (!isValidIsoDate(event.end) || event.end < event.start) return false;
  if (normalized(event.vehicleType || event.vehicle_type) !== "moto") return false;
  if (normalized(event.eventStatus) !== "confirmed") return false;
  if (!ALLOWED_DISCIPLINES.has(normalized(event.discipline))) return false;
  if (!ALLOWED_SOURCES.has(normalized(event.sourceType))) return false;
  if (!/^https:\/\//.test(event.sourceUrl) || !/^https:\/\//.test(event.officialUrl || "")) return false;

  if (hasDirectTopic(event)) return true;
  const topic = normalized([event.title, event.championship, ...event.tags].join(" "));
  return TOY_RUN.test(topic) && CHRISTMAS_TOPIC.test(topic)
    && /\b(?:moto|motos|motera|motero|motoristas|motorcycles?)\b/.test(topic);
}

export function buildPapanoeladasModel(events: EventItem[], now: Date) {
  const today = madridIsoDate(now);
  const seenIds = new Set<string>();
  const seenSlugs = new Set<string>();
  const unique = events.filter((event) => {
    if (!isPapanoeladaEvent(event)) return false;
    const slug = event.slug || event.id;
    if (seenIds.has(event.id) || seenSlugs.has(slug)) return false;
    seenIds.add(event.id);
    seenSlugs.add(slug);
    return true;
  });
  const chronological = (a: EventItem, b: EventItem) =>
    a.start.localeCompare(b.start) || a.title.localeCompare(b.title, "es");
  const upcoming = unique
    .filter((event) => effectiveMotorcycleEventEnd(event) >= today)
    .sort(chronological);
  const past = unique
    .filter((event) => effectiveMotorcycleEventEnd(event) < today)
    .sort((a, b) => -chronological(a, b));
  return { today, upcoming, past, total: unique.length };
}
