import type { EventItem } from "@/types/event";
import { normalizeSeoText } from "@/lib/seo-taxonomy";
import { V2_DISCIPLINE_FALLBACKS } from "@/components/redesign-v2/discipline-fallback-manifest";
import { isValidV2EventImageSource, type V2AssignedEventImage } from "@/components/redesign-v2/discipline-fallback-resolver";

const fallbackIds = {
  ascent: ["rallyes-06", "rallyes-07", "rallyes-08"],
  asphalt: ["rallyes-01", "rallyes-03", "rallyes-05", "rallyes-09", "rallyes-10"],
  gravel: ["rallyes-02"],
  sprint: ["rallyes-11", "rallyes-05"],
  historic: ["clasicos-05", "clasicos-01"],
  raid: ["offroad-04"],
  eco: ["rutas-02", "rutas-04"],
};

const assets = new Map(V2_DISCIPLINE_FALLBACKS.map(asset => [asset.id, asset]));

function compatibleImages(event: EventItem) {
  const discipline = normalizeSeoText(event.discipline);
  const text = normalizeSeoText([event.title, event.championship, ...event.tags].join(" "));
  if (/subida|montana/.test(discipline)) return fallbackIds.ascent;
  if (/rally tt|\bbaja\b/.test(discipline + " " + text)) return fallbackIds.raid;
  if (/eco rally|ecorally/.test(discipline + " " + text)) return fallbackIds.eco;
  if (/historico|regularidad/.test(discipline)) return fallbackIds.historic;
  if (/tierra|gravel|rallycar/.test(discipline + " " + text)) return fallbackIds.gravel;
  if (/rally\s?sprint/.test(discipline)) return fallbackIds.sprint;
  if (/asfalto|cera/.test(text)) return fallbackIds.asphalt;
  // A generic rally label does not identify a surface. An image of a rally car
  // on a road is representative without borrowing from another specialty.
  return ["rallyes-03", "rallyes-05"];
}

export function assignRallyCalendarImages(events: readonly EventItem[]) {
  const usage = new Map<string, number>();
  const images = new Map<string, V2AssignedEventImage>();
  const own = events.map(event => {
    const src = event.imageUrl?.trim();
    return src && isValidV2EventImageSource(src) ? src : null;
  });
  const sequence: Array<string | null> = [];

  for (const [index, event] of events.entries()) {
    const ownSource = own[index];
    let image: V2AssignedEventImage = { src: null, kind: "neutral", alt: "" };
    if (ownSource) {
      image = { src: ownSource, kind: "event", alt: `Imagen del evento ${event.title.trim()}` };
    } else {
      const pool = compatibleImages(event).flatMap(id => assets.get(id) ?? []);
      const nonAdjacent = pool.filter(({ src }) => src !== sequence[index - 1] && src !== own[index + 1]);
      const desktopOtherEnd = index % 3 === 0 ? own[index + 2] : index % 3 === 2 ? sequence[index - 2] : null;
      const spaced = nonAdjacent.filter(({ src }) => src !== desktopOtherEnd);
      const candidates = spaced.length ? spaced : nonAdjacent.length ? nonAdjacent : pool;
      const selected = candidates.reduce<(typeof pool)[number] | undefined>((best, candidate) =>
        !best || (usage.get(candidate.id) ?? 0) < (usage.get(best.id) ?? 0) ? candidate : best, undefined);
      if (selected) {
        usage.set(selected.id, (usage.get(selected.id) ?? 0) + 1);
        image = {
          src: selected.src, kind: "representative", alt: "", label: "Imagen representativa", fallbackId: selected.id,
        };
      }
    }
    images.set(event.id, image);
    sequence.push(image.src);
  }

  return images;
}
