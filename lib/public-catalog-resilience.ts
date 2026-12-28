import type { EventItem } from "@/types/event";

export const PUBLIC_CATALOG_TTL_MS = 60_000;
export const PUBLIC_CATALOG_RETRY_MS = 20_000;
export const PUBLIC_CATALOG_MAX_STALE_MS = 48 * 60 * 60_000;

export type PublicCatalogSnapshot = {
  capturedAt: string;
  updatedAt: string;
  events: EventItem[];
};

export type PublicCatalogResult = PublicCatalogSnapshot & {
  status: "fresh" | "stale" | "unavailable";
};

/** A successful complete catalogue is the only value allowed to become a cache entry. */
export function createSingleFlight<T>(load: () => Promise<T>, now = Date.now) {
  let pending: Promise<T> | undefined;
  let last: { value: T; at: number } | undefined;
  let retryAfter = 0;
  return async (): Promise<T> => {
    if (last && now() - last.at < PUBLIC_CATALOG_TTL_MS) return last.value;
    if (pending) return pending;
    if (now() < retryAfter) throw new Error("Public catalogue retry cooldown.");
    pending = Promise.resolve().then(load).then((value) => {
      last = { value, at: now() };
      retryAfter = 0;
      return value;
    }).catch((error: unknown) => {
      retryAfter = now() + PUBLIC_CATALOG_RETRY_MS;
      throw error;
    }).finally(() => { pending = undefined; });
    return pending;
  };
}

export function classifySnapshot(snapshot: PublicCatalogSnapshot, now = Date.now()): PublicCatalogResult | null {
  const timestamp = Date.parse(snapshot.capturedAt);
  if (!Number.isFinite(timestamp) || timestamp > now + 60_000 || now - timestamp > PUBLIC_CATALOG_MAX_STALE_MS) return null;
  return { ...snapshot, status: now - timestamp < PUBLIC_CATALOG_TTL_MS ? "fresh" : "stale" };
}

export function createResilientPublicCatalog(
  load: () => Promise<PublicCatalogSnapshot>,
  seed: PublicCatalogSnapshot | null,
  now = Date.now,
) {
  let lastGood: PublicCatalogSnapshot | null = null;
  let pending: Promise<PublicCatalogResult> | undefined;
  let retryAfter = 0;
  const fallback = (): PublicCatalogResult => {
    const candidates = [lastGood, seed].filter((value): value is PublicCatalogSnapshot => value !== null)
      .sort((a, b) => Date.parse(b.capturedAt) - Date.parse(a.capturedAt));
    for (const candidate of candidates) {
      const available = classifySnapshot(candidate, now());
      if (available) return { ...available, status: "stale" };
    }
    return { events: [], capturedAt: "", updatedAt: "", status: "unavailable" };
  };
  return async (): Promise<PublicCatalogResult> => {
    if (lastGood) {
      const current = classifySnapshot(lastGood, now());
      if (current?.status === "fresh") return current;
    }
    if (pending) return pending;
    if (now() < retryAfter) return fallback();
    pending = Promise.resolve().then(load).then((snapshot) => {
      const available = classifySnapshot(snapshot, now());
      if (!available) throw new Error("Public catalogue snapshot expired.");
      if (available.status === "stale") retryAfter = now() + PUBLIC_CATALOG_RETRY_MS;
      else retryAfter = 0;
      lastGood = snapshot;
      return available;
    }).catch(() => {
      retryAfter = now() + PUBLIC_CATALOG_RETRY_MS;
      return fallback();
    }).finally(() => { pending = undefined; });
    return pending;
  };
}
