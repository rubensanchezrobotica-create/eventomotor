import type { EventItem } from "@/types/event";
import { V2_DISCIPLINE_FALLBACKS } from "./discipline-fallback-manifest";
import { isValidV2EventImageSource, type V2AssignedEventImage } from "./discipline-fallback-resolver";

type TrackCardEvent = Pick<EventItem, "id" | "imageUrl" | "title">;

const representativeIds = {
  motorcycle: ["circuito-08", "circuito-02", "circuito-05", "circuito-06"],
  car: ["circuito-16", "circuito-03", "circuito-01"],
} as const;

export function assignV2TrackParticipationImages(
  events: readonly TrackCardEvent[],
  family: keyof typeof representativeIds,
): Map<string, V2AssignedEventImage> {
  const pool = representativeIds[family].map(id => {
    const asset = V2_DISCIPLINE_FALLBACKS.find(candidate => candidate.id === id);
    if (!asset) throw new Error(`Missing V2 track participation image: ${id}`);
    return asset;
  });
  const ownSources = events.map(event => {
    const src = event.imageUrl?.trim();
    return src && isValidV2EventImageSource(src) ? src : null;
  });
  const usage = new Map<string, number>();
  const images = new Map<string, V2AssignedEventImage>();
  let previous: string | null = null;
  let previousTwo: string | null = null;

  // Use the full filtered order so the rotation continues across page boundaries.
  for (const [index, event] of events.entries()) {
    const ownSource = ownSources[index];
    let image: V2AssignedEventImage;
    if (ownSource) {
      image = { src: ownSource, kind: "event", alt: `Imagen del evento ${event.title.trim()}` };
    } else {
      const nonAdjacent = pool.filter(({ src }) => src !== previous && src !== ownSources[index + 1]);
      // Adjacency covers the one- and two-column layouts. Check the far end of desktop rows too.
      const column = index % 3;
      const otherEndOfRow = column === 0 ? ownSources[index + 2] : column === 2 ? previousTwo : null;
      const spaced = nonAdjacent.filter(({ src }) => src !== otherEndOfRow);
      const candidates = spaced.length ? spaced : nonAdjacent.length ? nonAdjacent : pool;
      const selected = candidates.reduce((best, candidate) =>
        (usage.get(candidate.id) ?? 0) < (usage.get(best.id) ?? 0) ? candidate : best);
      usage.set(selected.id, (usage.get(selected.id) ?? 0) + 1);
      image = {
        src: selected.src,
        kind: "representative",
        alt: "",
        label: "Imagen representativa",
        fallbackId: selected.id,
      };
    }
    images.set(event.id, image);
    previousTwo = previous;
    previous = image.src;
  }

  return images;
}
