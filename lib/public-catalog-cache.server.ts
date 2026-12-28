import "server-only";
import { gzipSync, gunzipSync } from "node:zlib";
import { unstable_cache } from "next/cache";
import snapshot from "@/data/public-event-catalog-snapshot.json";
import {
  createResilientPublicCatalog,
  createSingleFlight,
  PUBLIC_CATALOG_TTL_MS,
  type PublicCatalogSnapshot,
} from "@/lib/public-catalog-resilience";

// Cache a single atomic, compressed generation, not separate pages (which could
// mix versions). The current catalogue is larger than Vercel's 2 MB item limit.
// A failed refresh throws; Next preserves the previous successful entry.
export function createCachedPublicCatalog(load: () => Promise<PublicCatalogSnapshot>) {
  const fetchOnce = createSingleFlight(load);
  const project = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const persistent = unstable_cache(async () => {
    const value = await fetchOnce();
    return gzipSync(JSON.stringify(value)).toString("base64");
  }, ["eventomotor-public-catalog-v1", project], { revalidate: PUBLIC_CATALOG_TTL_MS / 1000, tags: ["public-event-catalog"] });
  // Project scope is part of the key, preventing preview/live projects sharing a catalogue.
  const scoped = async () => {
    const packed = await persistent();
    return JSON.parse(gunzipSync(Buffer.from(packed, "base64")).toString("utf8")) as PublicCatalogSnapshot;
  };
  // Seed is only from the public production API, and is never used for other Supabase projects.
  const productionUrl = "https://lovhbsxihpggrwnunjcz.supabase.co";
  const seed = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "") === productionUrl
    ? snapshot as PublicCatalogSnapshot : null;
  return createResilientPublicCatalog(scoped, seed);
}
