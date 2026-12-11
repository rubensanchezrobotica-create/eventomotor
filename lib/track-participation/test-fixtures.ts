import type { AuditedRodada } from "@/app/rodadas-moto-2027/model";
import type { Trackday } from "@/app/trackdays-espana-2027/model";

const date = "2027-01-02";
const common = {
  title: "Tandas de motos en Almería",
  championship: "Trackday",
  discipline: "Tandas",
  start: date,
  end: "2027-01-05",
  venue: "Circuito de Almería",
  city: "Tabernas",
  province: "Almería",
  region: "Andalucía",
  country: "ES",
  level: "Publicado",
  source: "Fixture de pruebas",
  sourceUrl: "https://example.test/agenda",
  officialUrl: "https://example.test/agenda",
  ticketUrl: "",
  tags: ["Tandas"],
  featured: false,
  visible: true,
  eventStatus: "confirmed",
} as const;

export const motorCalendarFixtures: AuditedRodada[] = Array.from({ length: 14 }, (_, i) => ({
  ...common, tags: [...common.tags],
  id: "moto-model-" + i, slug: "moto-model-" + i,
  start: i < 9 ? date : "2027-02-01",
  end: i < 9 ? common.end : "2027-02-02",
  vehicleType: "moto", vehicle_type: "moto",
  audited: true, circuit: common.venue, operator: common.source, format: "TANDAS_POR_NIVEL",
  admission: "MOTO_PROPIA",
}));

export const carCalendarFixtures: Trackday[] = Array.from({ length: 14 }, (_, i) => ({
  ...common, tags: [...common.tags],
  title: "Tandas de coches en Almería", id: "car-model-" + i, slug: "car-model-" + i,
  start: i < 7 ? date : "2027-02-01",
  end: i < 7 ? common.end : "2027-02-02",
  vehicleType: "coche", vehicle_type: "coche", access: i % 2 ? "propio-o-alquiler" : "coche-propio",
}));
