import assert from "node:assert/strict";
import { test } from "node:test";
import type { EventItem } from "@/types/event";
import { auditedFairs, heldOrExcludedFairIds } from "./editorial";
import { buildFairsCalendar, fairCalendarHref, fairsStructuredData, ferias2027Metadata } from "./model";

const now = new Date("2026-12-15T12:00:00Z");
const baseEvent: EventItem = {
  id: "radar-fair", slug: "feria-del-automovil-2027", title: "Feria del Automóvil 2027",
  start: "2027-06-07", end: "2027-06-09", country: "ES", city: "Madrid", province: "Madrid",
  region: "Comunidad de Madrid", venue: "IFEMA", discipline: "Feria", source: "Organizador",
  sourceUrl: "https://example.test/feria/2027", ticketUrl: "", championship: "", level: "",
  tags: [], featured: false, visible: true, sourceType: "organizer", eventStatus: "confirmed",
  dataQuality: "reviewed", needsReview: false, verifiedAt: now.toISOString(),
};

const audited = [...auditedFairs].map(([id, details]): EventItem => ({
  ...baseEvent, id, slug: details.slug, start: details.start, end: details.end,
  title: details.slug, dataQuality: "needs_review", needsReview: true, verifiedAt: undefined,
}));

test("the audited 21 windows render 20 editions over two pages, with matching ItemList", () => {
  const first = buildFairsCalendar(audited, now, {});
  const next = buildFairsCalendar(audited, now, { pagina: "2" });
  assert.equal(first.filtered.length, 20);
  assert.equal(first.totalPages, 2);
  assert.equal(first.displayed.length + next.displayed.length, 20);
  assert.equal(fairsStructuredData(first.displayed)[1].itemListElement.length, first.displayed.length);
  assert.equal(new Set([...first.displayed, ...next.displayed].map(({ window }) => window.edition)).size, 20);
});

test("Caravaning Alicante preserves both real windows and counts one fair", () => {
  const february = buildFairsCalendar(audited, now, { mes: "02" });
  assert.equal(february.filtered.length, 1);
  assert.equal(february.monthCounts.get("02"), 1);
  const [fair] = february.displayed;
  assert.equal(fair.window.event.end, "2027-02-07");
  assert.equal(fair.additionalWindows[0].event.start, "2027-02-12");
  const inBetween = new Date("2027-02-09T12:00:00Z");
  assert.equal(buildFairsCalendar(audited, inBetween, { mes: "02" }).displayed[0].window.event.start, "2027-02-12");
  assert.equal(buildFairsCalendar(audited, inBetween, { mes: "02", periodo: "archivo" }).displayed[0].window.event.end, "2027-02-07");
});

test("manual holds, excluded rows and audit drift are filtered even if marked reviewed", () => {
  const excluded = [...heldOrExcludedFairIds].map(id => ({ ...baseEvent, id, slug: id }));
  const disputed = { ...audited[0], end: "2027-01-25" };
  assert.equal(buildFairsCalendar([...excluded, disputed], now, {}).filtered.length, 0);
});

test("published Radar fairs can enter only with verifiable data, scope and a valid state", () => {
  const filtered = buildFairsCalendar([baseEvent, { ...baseEvent, id: "duplicate", slug: "duplicated-edition" }], now, {});
  assert.equal(filtered.filtered.length, 1);
  for (const change of [
    { country: "FR" }, { visible: false }, { needsReview: true }, { sourceUrl: "" }, { discipline: "Rally" },
    { title: "Feria gastronómica" }, { eventStatus: "cancelled" }, { title: "Concentración y feria del automóvil" },
  ]) assert.equal(buildFairsCalendar([{ ...baseEvent, ...change }], now, {}).filtered.length, 0);
});

test("filters intersect over the same dataset and encode their state for navigation", () => {
  const provisional = { ...baseEvent, id: "provisional", slug: "salon-moto", title: "Salón de la Moto", eventStatus: "tentative" };
  const calendar = buildFairsCalendar([baseEvent, provisional], now, {
    q: "automovil", mes: "06", provincia: "Madrid", tipo: "Salón del automóvil", estado: "confirmed",
  });
  assert.equal(calendar.filtered.length, 1);
  assert.equal(calendar.displayed[0].window.event.id, baseEvent.id);
  assert.match(fairCalendarHref(calendar.query, 2), /\bmes=06\b.*\bpagina=2#eventos$/);
  assert.equal(buildFairsCalendar([baseEvent, provisional], now, { estado: "tentative" }).displayed[0].window.status, "tentative");
});

test("only the unfiltered production landing is indexable, with one canonical in every environment", () => {
  const canonical = { canonical: "https://www.eventomotor.com/ferias-motor-espana-2027" };
  const landing = ferias2027Metadata({}, "production");
  assert.deepEqual(landing.alternates, canonical);
  assert.deepEqual(landing.robots, { index: true, follow: true });
  assert.deepEqual(ferias2027Metadata({ utm_source: "agenda" }, "production").robots, landing.robots);
  for (const key of ["q", "mes", "provincia", "tipo", "acceso", "estado", "periodo", "pagina"]) {
    const filtered = ferias2027Metadata({ [key]: "" }, "production");
    assert.deepEqual(filtered.alternates, canonical);
    assert.deepEqual(filtered.robots, { index: false, follow: true });
  }
  for (const query of [{}, { mes: "02" }]) {
    const preview = ferias2027Metadata(query, "preview");
    assert.deepEqual(preview.alternates, canonical);
    assert.deepEqual(preview.robots, { index: false, follow: false });
  }
});
