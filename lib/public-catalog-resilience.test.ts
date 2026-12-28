import assert from "node:assert/strict";
import test from "node:test";
import { createResilientPublicCatalog, createSingleFlight, PUBLIC_CATALOG_MAX_STALE_MS, PUBLIC_CATALOG_RETRY_MS, PUBLIC_CATALOG_TTL_MS, type PublicCatalogSnapshot } from "./public-catalog-resilience";
import type { EventItem } from "@/types/event";

const initial = Date.parse("2026-12-28T11:42:00Z");
const event = { id: "known", slug: "known", title: "Known event" } as EventItem;
const snapshot = (now: number, events = [event]): PublicCatalogSnapshot => ({ capturedAt: new Date(now).toISOString(), updatedAt: new Date(now).toISOString(), events });

test("simultaneous cold requests share a single load, then reuse the successful catalogue", async () => {
  let calls = 0;
  let now = initial;
  const load = createResilientPublicCatalog(async () => { calls++; return snapshot(now); }, null, () => now);
  const results = await Promise.all(Array.from({ length: 100 }, () => load()));
  assert.equal(calls, 1);
  assert.ok(results.every((r) => r.status === "fresh" && r.events[0].id === event.id));
  now += PUBLIC_CATALOG_TTL_MS - 1;
  await load();
  assert.equal(calls, 1);
  now += 1;
  await load();
  assert.equal(calls, 2);
});

test("failed refresh preserves last known good data, never caches an empty error, and backs off", async () => {
  let calls = 0, now = initial, fails = false;
  const load = createResilientPublicCatalog(async () => {
    calls++;
    if (fails) throw new Error("502");
    return snapshot(now);
  }, null, () => now);
  await load();
  fails = true;
  now += PUBLIC_CATALOG_TTL_MS + 1;
  const outage = await Promise.all(Array.from({ length: 50 }, () => load()));
  assert.ok(outage.every((r) => r.status === "stale" && r.events.length === 1));
  assert.equal(calls, 2);
  await load();
  assert.equal(calls, 2);
  now += PUBLIC_CATALOG_RETRY_MS;
  fails = false;
  assert.equal((await load()).status, "fresh");
  assert.equal(calls, 3);
});

test("cold outage uses only a recent seed and honestly reports unavailable after expiry", async () => {
  let now = initial;
  const load = createResilientPublicCatalog(async () => { throw new Error("offline"); }, snapshot(now), () => now);
  assert.deepEqual((await load()).events, [event]);
  assert.equal((await load()).status, "stale");
  now += PUBLIC_CATALOG_MAX_STALE_MS + 1;
  assert.equal((await load()).status, "unavailable");
  assert.deepEqual((await load()).events, []);
});

test("single flight never returns an old value as a successful refresh after an error", async () => {
  let now = initial, fails = false, calls = 0;
  const fetchOnce = createSingleFlight(async () => { calls++; if (fails) throw new Error("offline"); return 1; }, () => now);
  assert.deepEqual(await Promise.all(Array.from({ length: 10 }, fetchOnce)), Array(10).fill(1));
  assert.equal(calls, 1);
  now += PUBLIC_CATALOG_TTL_MS;
  fails = true;
  await assert.rejects(fetchOnce(), /offline/);
  await assert.rejects(fetchOnce(), /cooldown/);
  assert.equal(calls, 2);
});

test("authoritative empty catalogue from a valid refresh is not replaced with the old seed", async () => {
  const load = createResilientPublicCatalog(async () => snapshot(initial, []), snapshot(initial), () => initial);
  const result = await load();
  assert.equal(result.status, "fresh");
  assert.deepEqual(result.events, []);
});

test("checked-in cold-start catalogue contains only projected public, unique non-cancelled rows", async () => {
  const { readFile } = await import("node:fs/promises");
  const seed = JSON.parse(await readFile(new URL("../data/public-event-catalog-snapshot.json", import.meta.url), "utf8")) as PublicCatalogSnapshot;
  assert.ok(Number.isFinite(Date.parse(seed.capturedAt)));
  assert.ok(seed.events.length >= 1000);
  assert.equal(new Set(seed.events.map(e => e.id)).size, seed.events.length);
  assert.equal(new Set(seed.events.map(e => e.slug)).size, seed.events.length);
  for (const e of seed.events) {
    assert.equal(e.visible, true);
    assert.notEqual(e.eventStatus?.trim().toLowerCase(), "cancelled");
    assert.equal("notes" in e, false);
    assert.equal("importMethod" in e, false);
    assert.equal("confidenceScore" in e, false);
    assert.ok(e.title && e.slug && e.start);
  }
});
