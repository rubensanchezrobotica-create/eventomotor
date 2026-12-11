import assert from "node:assert/strict";
import test from "node:test";
import { buildRodadasCalendar, type AuditedRodada } from "./model";
import { motorCalendarFixtures } from "@/lib/track-participation/test-fixtures";

const audited = motorCalendarFixtures;
const reference = new Date("2026-12-10T12:00:00Z");
const base = audited[0];

test("audited 2027 inventory is unique, chronological and paginated", () => {
  const model = buildRodadasCalendar([...audited, base, { ...base, id: "another-id" }], 2027, reference);
  assert.equal(model.upcoming.length, audited.length);
  assert.deepEqual(model.upcoming.map(event => event.start), model.upcoming.map(event => event.start).sort());
  assert.equal(model.displayed.length, 12);
  const second = buildRodadasCalendar(audited, 2027, reference, { pagina: "2" });
  assert.equal(second.page, 2);
  assert.equal(second.displayed[0].id, model.upcoming[12].id);
});

test("excludes unverified, cancelled, postponed, hidden, restricted, cars, competition and other years", () => {
  const mutations: Partial<AuditedRodada>[] = [
    { audited: false }, { eventStatus: "cancelled" }, { eventStatus: "postponed" }, { visible: false },
    { admission: "ACCESO_RESTRINGIDO" }, { admission: "REQUISITOS_PENDIENTES" }, { admission: "VEHICULO_PROPORCIONADO" },
    { vehicleType: "coche", vehicle_type: "coche" }, { format: "ENTRENAMIENTO_COMPETICION" },
    { format: "TEST_RESTRINGIDO" }, { format: "FORMATO_PENDIENTE" },
    { discipline: "Velocidad", title: "MotoGP Aragón", championship: "MotoGP", tags: [] },
    { dataQuality: "pending_date" }, { sourceUrl: "http://example.test/no" },
    { start: "2026-12-31", end: "2027-01-03" }, { start: "2028-01-01", end: "2028-01-02" },
    { start: "2027-02-31" }, { end: "2027-01-01" },
  ];
  for (const attrs of mutations) {
    assert.equal(buildRodadasCalendar([{ ...base, ...attrs }], 2027, reference).upcoming.length, 0, JSON.stringify(attrs));
  }
});

test("month, circuit, organizer, modality and accent-insensitive search intersect", () => {
  const event = audited.find(event => event.circuit.includes("Almería"))!;
  const selector = { mes: event.start.slice(5, 7), circuito: event.circuit, modalidad: event.format,
    organizador: event.operator, q: "almeria" };
  const subset = buildRodadasCalendar(audited, 2027, reference, selector);
  assert(subset.displayed.some(found => found.id === event.id));
  assert(subset.displayed.every(found => found.circuit === event.circuit && found.format === event.format
    && found.operator === event.operator && found.start.slice(5, 7) === selector.mes));
  assert.equal(buildRodadasCalendar(audited, 2027, reference, { q: "zzz-rodada-inexistente" }).displayed.length, 0);
});

test("invalid query values are ignored and active events end on the local calendar day", () => {
  const result = buildRodadasCalendar(audited, 2027, reference, { mes: "13", q: ["first", "second"], pagina: "-1" });
  assert.deepEqual(result.query, { q: "", mes: "", circuito: "", organizador: "", modalidad: "" });
  assert.equal(result.page, 1);
  const after = new Date("2027-01-05T23:30:00Z");
  const history = buildRodadasCalendar(audited, 2027, after);
  assert(history.archive.some(event => event.id === base.id));
  assert(history.upcoming.every(event => event.end >= "2027-01-06"));
});
