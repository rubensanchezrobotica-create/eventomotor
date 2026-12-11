import assert from "node:assert/strict";
import test from "node:test";
import { carCalendarFixtures } from "@/lib/track-participation/test-fixtures";
import { buildTrackdaysCalendar, type Trackday } from "./model";

const now = new Date("2026-12-10T12:00:00+01:00");
const car = carCalendarFixtures[0];

test("Trackdays paginates without duplicating and combines month and search", () => {
  const events = [...carCalendarFixtures, car, { ...car, id: "same-slug" }];
  const first = buildTrackdaysCalendar(events, 2027, now, {});
  const second = buildTrackdaysCalendar(events, 2027, now, { pagina: "02" });
  assert.equal(first.displayed.length, 12);
  assert.equal(second.displayed.length, 2);
  assert.equal(new Set([...first.displayed, ...second.displayed].map(e => e.id)).size, 14);
  assert.equal(buildTrackdaysCalendar(events, 2027, now, { mes: "02", q: "almeria" }).displayed.length, 7);
  assert.equal(buildTrackdaysCalendar(events, 2027, now, { q: "no-corresponde" }).displayed.length, 0);
});

test("Trackdays excludes closed, wrong family, wrong year and cancelled events", () => {
  const invalid: Partial<Trackday>[] = [
    { access: "testing" }, { access: "experiencia" }, { access: "pendiente" },
    { visible: false }, { eventStatus: "cancelled" }, { eventStatus: "postponed" },
    { vehicleType: "moto" }, { start: "2026-12-31" },
  ];
  for (const change of invalid) {
    assert.equal(buildTrackdaysCalendar([{ ...car, ...change }], 2027, now, {}).upcoming.length, 0);
  }
  assert.equal(buildTrackdaysCalendar([car], 2027, new Date("2027-01-06T12:00Z"), {}).archive.length, 1);
});
