import assert from "node:assert/strict";
import test from "node:test";
import type { EventItem } from "@/types/event";
import { buildPapanoeladasModel, isPapanoeladaEvent } from "./papanoeladas-model";

function event(id: string, title: string, start: string, overrides: Partial<EventItem> = {}): EventItem {
  return {
    id,
    slug: id,
    title,
    championship: "",
    discipline: "Concentración",
    start,
    end: start,
    venue: "Plaza",
    city: "Madrid",
    province: "Madrid",
    region: "Madrid",
    country: "ES",
    level: "",
    source: "Organizador",
    sourceUrl: "https://example.org/2026",
    officialUrl: "https://example.org/2026",
    sourceType: "organizer",
    ticketUrl: "",
    tags: [],
    vehicleType: "moto",
    eventStatus: "confirmed",
    dataQuality: "needs_review",
    featured: false,
    visible: true,
    ...overrides,
  };
}

const initial = [
  event("sevilla", "V Papanoelada Motera Sevilla", "2026-12-06", { sourceType: "federation" }),
  event("fraga", "Papanoelada Motera Fraga", "2026-12-12", { sourceType: "municipal" }),
  event("palomares", "I Papanoelada Palomares", "2026-12-13", { sourceType: "federation" }),
  event("alcorcon", "III Papanoelada Solidaria Alcorcón", "2026-12-19"),
  event("madrid", "Papanoelada APM Family Riders Madrid", "2026-12-20"),
  event("roquetas", "V Papanoelada Motera Roquetas", "2026-12-20", { discipline: "Rutas" }),
  event("almansa", "VI Papanoelada Motera Solidaria Almansa", "2026-12-20", { sourceType: "municipal" }),
  event("valadouro", "Papanoelada Moteira Valadouro", "2026-12-24", { sourceType: "municipality" }),
];

test("selecciona ocho convocatorias iniciales y admite Rutas sin lista fija de IDs", () => {
  const model = buildPapanoeladasModel([...initial].reverse(), new Date("2026-12-01T10:00:00Z"));
  assert.equal(model.upcoming.length, 8);
  assert.equal(model.past.length, 0);
  assert.equal(model.upcoming[0].id, "sevilla");
  assert.equal(model.upcoming.at(-1)?.id, "valadouro");
  assert.ok(model.upcoming.some((item) => item.id === "roquetas"));
  const additional = event("radar-new", "Motonoelada de prueba", "2026-12-26");
  assert.equal(buildPapanoeladasModel([...initial, additional], new Date("2026-12-01")).upcoming.length, 9);
});

test("admite variantes temáticas inequívocas y Toy Run solo con contexto motero navideño", () => {
  for (const title of ["Papá Noel motero", "Papa Noelada", "Papanoelada Moteira", "Motonoelada"]) {
    assert.equal(isPapanoeladaEvent(event(title, title, "2026-12-20")), true, title);
  }
  for (const title of ["Toy Run motera navideña 2026", "Toy Run motero navideño 2026", "Christmas Moto Toy Run"]) {
    assert.equal(isPapanoeladaEvent(event(title, title, "2026-12-20")), true, title);
  }
  assert.equal(isPapanoeladaEvent(event("toys", "Toy Run solidaria", "2026-12-20")), false);
});

test("limita la landing española a EventItem con país ES", () => {
  const base = event("country", "Papanoelada motera", "2026-12-20");
  assert.equal(isPapanoeladaEvent(base), true);
  for (const country of ["PT", "FR", "ZZ", ""]) {
    assert.equal(isPapanoeladaEvent({ ...base, country }), false, country || "missing");
  }
});

test("excluye falsos positivos y fuentes o estados insuficientes", () => {
  const base = event("base", "Papanoelada motera", "2026-12-20");
  const excluded = [
    { title: "V Rallye de Nadal", vehicleType: "coche", discipline: "Regularidad" },
    { title: "Nadal Montblanc", vehicleType: "coche", discipline: "Slalom" },
    { title: "Moto Almuerzo Navideño" },
    { title: "Concentración Motera de Navidad" },
    { vehicleType: "coche" },
    { vehicleType: "karting" },
    { visible: false },
    { eventStatus: "cancelled" },
    { eventStatus: "" },
    { sourceType: "" },
    { officialUrl: "" },
    { start: "2027-12-20", end: "2027-12-20" },
    { start: "2026-11-20", end: "2026-11-20" },
    { start: "2026-12-32", end: "2026-12-32" },
    { end: "2026-12-19" },
  ];
  for (const [index, override] of excluded.entries()) {
    assert.equal(isPapanoeladaEvent({ ...base, ...override }), false, String(index));
  }
});

test("deduplica por ID y slug, y ordena próximos y archivo por fecha", () => {
  const dup = event("duplicate", "Papanoelada Motera Sevilla", "2026-12-06", { slug: "sevilla" });
  const model = buildPapanoeladasModel([initial[0], dup, initial[0], initial[1]], new Date("2026-12-10T12:00:00Z"));
  assert.deepEqual(model.past.map((item) => item.id), ["sevilla"]);
  assert.deepEqual(model.upcoming.map((item) => item.id), ["fraga"]);
  assert.equal(model.total, 2);
});

test("usa fecha Europe/Madrid y mueve a archivo tras la finalización, incluso en enero", () => {
  const crossing = event("crossing", "Papanoelada Motera Fin de Año", "2026-12-31", { end: "2027-01-01" });
  assert.equal(buildPapanoeladasModel([crossing], new Date("2026-12-31T23:30:00Z")).upcoming.length, 1);
  assert.equal(buildPapanoeladasModel([crossing], new Date("2027-01-01T23:30:00Z")).past.length, 1);
  const jan = buildPapanoeladasModel(initial, new Date("2027-01-02T10:00:00Z"));
  assert.equal(jan.upcoming.length, 0);
  assert.equal(jan.past.length, 8);
});
