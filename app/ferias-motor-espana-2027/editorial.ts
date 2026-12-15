// Decisiones de SEO.2027.FERIAS.INVENTORY.AUDIT.01, 15/12/2026.
// Las fechas y el estado del catálogo se comprueban contra esta evidencia antes de mostrar cada ficha.
export type FairSubtype =
  | "Aftermarket"
  | "Caravaning y vehículos camper"
  | "Clásicos y recambios"
  | "Motocicletas"
  | "Salón del automóvil"
  | "Vehículo de ocasión"
  | "Vehículos industriales y especiales"
  | "Tuning";
export type FairAccess = "Profesional" | "Público general";

type AuditedFair = {
  slug: string;
  start: string;
  end: string;
  subtype: FairSubtype;
  edition?: string;
  facets?: readonly FairSubtype[];
  access?: readonly FairAccess[];
  visitNote?: string;
};

export const auditedFairs = new Map<string, AuditedFair>([
  ["batch-l06-retro-malaga-2027-01-22", {slug: "retro-malaga-2027-01-22", start: "2027-01-22", end: "2027-01-24", subtype: "Clásicos y recambios", access: ["Público general"]}],
  ["batch-l15-vii-salon-caravaning-tiempo-libre-levante-2027-01-28", {slug: "vii-salon-caravaning-tiempo-libre-levante-2027-01-28", start: "2027-01-28", end: "2027-01-31", subtype: "Caravaning y vehículos camper"}],
  ["batch-l11-caravaning-alicante-weekend-1-2027-02-05", {slug: "caravaning-alicante-primer-fin-semana-2027-02-05", start: "2027-02-05", end: "2027-02-07", subtype: "Caravaning y vehículos camper", edition: "caravaning-alicante-2027"}],
  ["batch-l11-caravaning-alicante-weekend-2-2027-02-12", {slug: "caravaning-alicante-segundo-fin-semana-2027-02-12", start: "2027-02-12", end: "2027-02-14", subtype: "Caravaning y vehículos camper", edition: "caravaning-alicante-2027"}],
  ["batch-l15-fireca-2027-03-03", {slug: "fireca-2027-03-03", start: "2027-03-03", end: "2027-03-05", subtype: "Vehículos industriales y especiales", access: ["Profesional"]}],
  ["batch-l15-autoretro-girona-2027-03-06", {slug: "autoretro-girona-2027-03-06", start: "2027-03-06", end: "2027-03-07", subtype: "Clásicos y recambios"}],
  ["batch-l11-antic-auto-alicante-2027-03-13", {slug: "antic-auto-alicante-2027-03-13", start: "2027-03-13", end: "2027-03-14", subtype: "Clásicos y recambios", facets: ["Motocicletas"]}],
  ["batch-l23-154-fira-sant-josep-mollerussa-2027-03-18", {slug: "154-fira-sant-josep-mollerussa-2027-03-18", start: "2027-03-18", end: "2027-03-21", subtype: "Salón del automóvil"}],
  ["batch-l11-madrid-x-moto-2027-04-02", {slug: "madrid-x-moto-2027-04-02", start: "2027-04-02", end: "2027-04-04", subtype: "Motocicletas"}],
  ["batch-l06-motortec-madrid-2027-04-07", {slug: "motortec-madrid-2027-04-07", start: "2027-04-07", end: "2027-04-10", subtype: "Aftermarket", access: ["Profesional"]}],
  ["batch-l11-automobile-barcelona-2027-04-08", {slug: "automobile-barcelona-2027-04-08", start: "2027-04-08", end: "2027-04-18", subtype: "Salón del automóvil", access: ["Público general", "Profesional"], visitNote: "Público del 10 al 18 de abril. Días 8 y 9 para prensa y profesionales."}],
  ["batch-l26-retro-valladolid-2027-04-10", {slug: "retro-valladolid-2027-04-10", start: "2027-04-10", end: "2027-04-11", subtype: "Clásicos y recambios"}],
  ["batch-l21-ferimotor-albacete-2027-04-15", {slug: "ferimotor-albacete-2027-04-15", start: "2027-04-15", end: "2027-04-18", subtype: "Salón del automóvil", facets: ["Motocicletas", "Vehículo de ocasión"]}],
  ["batch-l13-xxiii-salon-vehiculo-ocasion-ifepa-2027-05-07", {slug: "xxiii-salon-vehiculo-ocasion-ifepa-2027-05-07", start: "2027-05-07", end: "2027-05-09", subtype: "Vehículo de ocasión"}],
  ["batch-l15-feria-vehiculos-ocasion-bizkaia-2027-05-07", {slug: "feria-vehiculos-ocasion-bizkaia-2027-05-07", start: "2027-05-07", end: "2027-05-09", subtype: "Vehículo de ocasión"}],
  ["batch-l15-llotja-automobil-moto-antiga-sils-2027-06-05", {slug: "llotja-automobil-moto-antiga-sils-2027-06-05", start: "2027-06-05", end: "2027-06-06", subtype: "Clásicos y recambios", facets: ["Motocicletas"]}],
  ["batch-l21-meeting-camper-iati-2027-06-11", {slug: "meeting-camper-iati-2027-06-11", start: "2027-06-11", end: "2027-06-13", subtype: "Caravaning y vehículos camper"}],
  ["batch-l06-retroauto-torre-pacheco-2027-09-24", {slug: "retroauto-torre-pacheco-2027-09-24", start: "2027-09-24", end: "2027-09-26", subtype: "Clásicos y recambios", facets: ["Motocicletas"]}],
  ["batch-l11-salon-caravaning-barcelona-2027-10-16", {slug: "salon-internacional-caravaning-barcelona-2027-10-16", start: "2027-10-16", end: "2027-10-24", subtype: "Caravaning y vehículos camper"}],
  ["batch-l13-42-salon-automovil-industrias-afines-ifepa-2027-11-19", {slug: "42-salon-automovil-industrias-afines-ifepa-2027-11-19", start: "2027-11-19", end: "2027-11-21", subtype: "Salón del automóvil"}],
  ["batch-l14-expobus-iberia-2027-11-24", {slug: "expobus-iberia-2027-11-24", start: "2027-11-24", end: "2027-11-26", subtype: "Vehículos industriales y especiales", access: ["Profesional", "Público general"]}],
]);

// HOLD: discrepancia de fechas, alcance editorial o falta de programa ferial.
export const heldOrExcludedFairIds = new Set([
  "batch-l18-fivitec-madrid-2027-04-07",
  "batch-l13-emobility-expo-world-congress-malaga-2027-04-27",
  "batch-l31-motorland-classic-festival-2027-10-23",
  // Excluidas: aplazamiento, concentraciones, competición o formato insuficientemente ferial.
  "admin-la-primera-del-ano-almansa-2027-01-10",
  "batch-l17-vii-concentracion-tuning-ruta-villuercas-2027-02-20",
  "batch-l06-classicmadrid-2027-02-26",
  "batch-l10-motorbeach-la-invernal-2027-02-26",
  "batch-l06-espiritu-montjuic-2027-04-02",
  "batch-l28-trial-2dall-2027-05-15",
  "batch-l16-xv-concentracion-nacional-club-seat-600-jaen-2027-06-05",
  "batch-l19-mallorca-car-week-2027-10-09",
  "batch-l30-v-concentracion-clasicos-badolatosa-2027-10-24",
  "admin-atlantic-ride-galicia-2027-06-11",
]);
