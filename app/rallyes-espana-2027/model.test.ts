import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import type { EventItem } from "@/types/event";
import { rallyes2027Published, RALLYES_2027_PATH } from "@/lib/rallyes-2027";
import { hoznayoExhibitionId, rallyes2027DocumentaryHolds } from "./editorial";
import { assignRallyCalendarImages } from "./images";
import { buildRallyCalendar, rallyCalendarHref, rallyes2027Metadata, rallyes2027StructuredData, rallyPublication } from "./model";

const now = new Date("2026-12-14T16:00:00Z");
const year = 2027;

function event(overrides: Partial<EventItem> = {}): EventItem {
  return {
    id: "fresh-rally", slug: "fresh-rally-2027", title: "Rally de Ávila 2027",
    championship: "CERA", discipline: "Rally", start: "2027-01-22", end: "2027-01-23",
    venue: "Sede del rally", city: "Ávila", province: "Ávila", region: "Castilla y León",
    country: "ES", level: "Nacional", source: "Escudería", sourceType: "organizer",
    sourceUrl: "https://example.test/2027", ticketUrl: "", tags: [], vehicleType: "coche",
    featured: false, visible: true, eventStatus: "confirmed", ...overrides,
  };
}

test("Rallyes 2027 lets new events in through the existing competitive classification and factual fields", () => {
  assert.equal(rallyPublication(event(), year), "confirmed");
  assert.equal(rallyPublication(event({ eventStatus: "tentative", sourceType: "federation" }), year), "tentative");
  assert.equal(rallyPublication(event({ discipline: "Otros", title: "Rallye piloto" }), year), "confirmed");
  assert.equal(rallyPublication(event({ vehicleType: "moto", title: "Rally moto" }), year), "excluded");
  assert.equal(rallyPublication(event({ discipline: "Circuito" }), year), "excluded");
  assert.equal(rallyPublication(event({ start: "2026-12-31", end: "2027-01-01" }), year), "excluded");
  assert.equal(rallyPublication(event({ start: "2027-12-31", end: "2028-01-01" }), year), "confirmed");
  for (const flags of [
    { visible: false }, { eventStatus: "postponed" }, { eventStatus: "cancelled" },
    { dataQuality: "draft" }, { end: "2027-01-21" }, { country: "PT" },
  ] satisfies Partial<EventItem>[]) {
    assert.equal(rallyPublication(event(flags), year), "excluded");
  }
});

test("inconsistent confirmation, missing primary evidence and the exact documented disputes stay out", () => {
  assert.equal(rallyPublication(event({ shortDescription: "Fecha pendiente de aprobación definitiva." }), year), "hold");
  assert.equal(rallyPublication(event({ sourceUrl: "https://example.test/calendario_provisional.pdf" }), year), "hold");
  assert.equal(rallyPublication(event({ sourceType: "media" }), year), "hold");
  assert.equal(rallyPublication(event({ sourceUrl: "" }), year), "hold");
  assert.equal(rallyes2027DocumentaryHolds.size, 24);
  for (const id of rallyes2027DocumentaryHolds) {
    assert.equal(rallyPublication(event({ id, verifiedAt: now.toISOString(), eventStatus: "tentative" }), year), "hold", id);
  }
  assert(rallyes2027DocumentaryHolds.has("batch-l32-rally-andalucia-sierra-morena-2027-04-24"));
  assert(rallyes2027DocumentaryHolds.has("batch-l32-rally-princesa-asturias-oviedo-2027-09-25"));
  assert(rallyes2027DocumentaryHolds.has("batch-l33-rallyracc-catalunya-historic-2027-04-10"));
});

test("calendar keeps editions apart, dedupes and lists Hoznayo as an exhibition only", () => {
  const title = "Calendario exacto";
  const rally = event({ title });
  const provisional = event({ id: "another", slug: "another", eventStatus: "tentative" });
  const exhibition = event({ id: hoznayoExhibitionId, slug: "hoznayo", title: "Rally Festival Hoznayo", discipline: "Rally Histórico" });
  const model = buildRallyCalendar([
    rally, rally, event({ id: "another-id", slug: rally.slug, title }), provisional, exhibition,
    event({ id: "old", slug: "old", start: "2026-01-01", end: "2026-01-01" }),
  ], year, now, {});
  assert.equal(model.entries.length, 2);
  assert.equal(model.confirmedCount, 1);
  assert.equal(model.tentativeCount, 1);
  assert.deepEqual(model.exhibitions.map(event => event.id), [hoznayoExhibitionId]);
  assert.deepEqual(rallyes2027StructuredData(model.displayed)[1].itemListElement,
    model.displayed.map((event, i) => ({
      "@type": "ListItem", position: i + 1, url: `https://www.eventomotor.com/evento/${event.slug}`, name: event.title,
    })));
});

test("month, province, modality, search, archive and state filters also govern pagination and link state", () => {
  const march = Array.from({ length: 14 }, (_, i) => event({
    id: `march-${i}`, slug: `march-${i}`, start: "2027-03-03", end: "2027-03-04",
    title: `Subida de Ávila ${i + 1}`.padEnd(22, " "), discipline: "Subida", eventStatus: "tentative",
  }));
  const c = buildRallyCalendar([event(), ...march], year, now, {
    q: "avila", mes: "03", provincia: "Ávila", modalidad: "Subida", estado: "tentative", pagina: "2",
  });
  assert.equal(c.filtered.length, 14);
  assert.equal(c.displayed.length, 2);
  assert.equal(c.page, 2);
  const href = rallyCalendarHref(c.query, c.page);
  const filtered = new URL(href, "https://example.test");
  assert.equal(filtered.hash, "#eventos");
  assert.equal(filtered.searchParams.get("provincia"), "Ávila");
  assert.equal(filtered.searchParams.get("estado"), "tentative");
  assert.equal(filtered.searchParams.get("pagina"), "2");
  assert.equal(new URL(rallyCalendarHref({ ...c.query, month: "01" }), "https://example.test").searchParams.get("pagina"), null);
  const empty = buildRallyCalendar(march, year, now, { mes: "12" });
  assert.equal(empty.filtered.length, 0);
  assert.equal(empty.query.month, "12");
  const past = buildRallyCalendar([event(), ...march], year, new Date("2027-03-03T23:10:00Z"), { periodo: "archivo" });
  assert.equal(past.upcoming.length, 14);
  assert.deepEqual(past.displayed.map(row => row.id), ["fresh-rally"]);
  assert.equal(new URL(rallyCalendarHref(past.query), "https://example.test").searchParams.get("periodo"), "archivo");
});

test("preview is private for crawlers and filters retain the one definitive canonical", () => {
  assert.equal(rallyes2027Published("preview"), false);
  assert.equal(rallyes2027Published("production"), true);
  assert.deepEqual(rallyes2027Metadata({}, "preview").robots, { index: false, follow: false });
  assert.deepEqual(rallyes2027Metadata({}, "production").robots, { index: true, follow: true });
  for (const key of ["q", "mes", "provincia", "modalidad", "estado", "periodo", "pagina"]) {
    const meta = rallyes2027Metadata({ [key]: "x" }, "production");
    assert.deepEqual(meta.robots, { index: false, follow: true });
    assert.equal(meta.alternates.canonical, "https://www.eventomotor.com" + RALLYES_2027_PATH);
  }
});

test("the route uses one strict read and ties metadata and visible cards to the calendar", () => {
  const page = fs.readFileSync(new URL("./page.tsx", import.meta.url), "utf8");
  const sitemap = fs.readFileSync(new URL("../sitemap.ts", import.meta.url), "utf8");
  assert.equal(page.match(/await getVisibleEventsStrict\(\)/g)?.length, 1);
  assert.match(page, /rallyes2027StructuredData\(calendar.displayed\)/);
  assert.match(page, /key=\{JSON.stringify\(\[query, calendar.page\]\)\}/);
  assert.match(sitemap, /rallyes2027Published\(\) \? \[sitemapEntry\(RALLYES_2027_PATH/);
  assert.equal(sitemap.match(/sitemapEntry\(RALLYES_2027_PATH/g)?.length, 1);
});

test("images preserve valid originals and rotate compatible assets across each row and page", () => {
  const ascents = Array.from({ length: 13 }, (_, i) => event({ id: String(i), discipline: "Subida", imageUrl: i ? undefined : "https://example.test/poster.png" }));
  const carRaid = event({ id: "raid", discipline: "Rally TT" });
  const historic = event({ id: "historic", discipline: "Regularidad" });
  const rows = [...ascents, carRaid, historic];
  const images = assignRallyCalendarImages(rows);
  assert.deepEqual([...images], [...assignRallyCalendarImages(rows)]);
  assert.equal(images.get("0")?.kind, "event");
  assert.equal(images.get("raid")?.fallbackId, "offroad-04");
  assert.match(images.get("historic")?.fallbackId ?? "", /^clasicos-/);
  for (const row of ascents.slice(1)) assert.match(images.get(row.id)?.fallbackId ?? "", /^rallyes-0[678]$/);
  for (const index of [1, 4, 7, 10, 12]) assert.notEqual(images.get(String(index))?.src, images.get(String(index - 1))?.src);
  for (const index of [3, 6, 9]) assert.equal(new Set(ascents.slice(index,index + 3).map(row => images.get(row.id)?.src)).size, 3);
});
