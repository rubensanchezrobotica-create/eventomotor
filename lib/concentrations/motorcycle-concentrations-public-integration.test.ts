import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import { buildOpportunityMetadata, getOpportunityPage } from "@/lib/opportunity-pages";

const root = process.cwd();
const source = (path: string) => readFileSync(resolve(root, path), "utf8");

test("metadata y contenido SEO conservan exactamente el contrato público", () => {
  const page = getOpportunityPage("concentraciones-moteras-2026");
  assert.ok(page);
  assert.equal(page.h1, "Concentraciones moteras 2026");
  assert.equal(
    page.title,
    "Concentraciones moteras 2026 | Calendario, motoalmuerzos y matinales | EventoMotor",
  );
  assert.equal(
    page.description,
    "Consulta el calendario de concentraciones moteras 2026 en España: motoalmuerzos, matinales, quedadas y eventos de motos por fecha, provincia y fuente oficial.",
  );
  const metadata = buildOpportunityMetadata(page);
  assert.deepEqual(metadata.title, { absolute: page.title });
  assert.equal(metadata.description, page.description);
  assert.deepEqual(metadata.alternates, {
    canonical: "https://www.eventomotor.com/concentraciones-moteras-2026",
  });
  assert.equal(page.faqs.length, 5);
});

test("la ruta usa searchParams como API request-time y abandona OpportunityPage", () => {
  const route = source("app/concentraciones-moteras-2026/page.tsx");
  assert.match(route, /searchParams:\s*Promise<Record<string, string \| string\[\] \| undefined>>/);
  assert.match(route, /PublicMotorcycleConcentrationsLanding/);
  assert.match(route, /year=\{2026\}/);
  assert.doesNotMatch(route, /OpportunityPage from/);
  assert.doesNotMatch(route, /force-dynamic|revalidate\s*=|generateStaticParams/);
});

test("el HTML server se construye con datos visibles, fecha de servidor y schemas del mismo modelo", () => {
  const publicLanding = source("components/concentrations/PublicMotorcycleConcentrationsLanding.tsx");
  assert.match(publicLanding, /Promise\.all\(\[getVisibleEvents\(\), searchParams\]\)/);
  assert.match(publicLanding, /buildMotorcycleConcentrationsModel/);
  assert.match(publicLanding, /new Date\(\)/);
  for (const schema of ["BreadcrumbList", "CollectionPage", "FAQPage", "ItemList"]) {
    assert.match(publicLanding, new RegExp(schema));
  }
  assert.match(publicLanding, /: model\.upcomingEvents/);
  assert.match(publicLanding, /jsonLdEvents\.slice\(0, 20\)/);
  assert.match(publicLanding, /jsonLdEvents\.length > 0/);
  assert.match(publicLanding, /buildMotorcycleConcentrationsModel\([\s\S]*?year,/);
  assert.match(publicLanding, /parseMotorcycleLandingQuery\(queryParams, year\)/);
});

test("las dos anualidades públicas usan shell, hero, tarjetas y filtros V2 sin render V1", () => {
  const publicLanding = source("components/concentrations/PublicMotorcycleConcentrationsLanding.tsx");
  const landing = source("components/concentrations/MotorcycleConcentrationsLandingV2.tsx");
  assert.match(publicLanding, /<V2InteriorShell/);
  assert.match(publicLanding, /<MotorcycleConcentrationsLandingV2/);
  assert.doesNotMatch(publicLanding, /year === 2026 \?|import MotorcycleConcentrationsLanding from/);
  assert.match(landing, /<EventCard/);
  assert.match(landing, /data-listing=\{`concentraciones-moteras-\$\{model\.year\}`\}/);
  assert.match(landing, /data-motorcycle-concentrations/);
  assert.match(landing, /Calendario \{model\.year\}/);
  assert.match(landing, /Archivo \{model\.year\}/);
  assert.match(landing, /Guía motera \{model\.year\}/);
  assert.match(landing, /concentraciones_moteras_\$\{model\.year\}/);
  assert.doesNotMatch(landing, /ConceptStaticHeader|ConceptFooter|ConceptStyles|RegionalEventCard|RegionalLanding\.module\.css/);
});

test("la vista V2 conserva filtros y parámetros de 2026, archivo, CTA y recursos SSR", () => {
  const landing = source("components/concentrations/MotorcycleConcentrationsLandingV2.tsx");
  assert.match(landing, /method="get"/);
  assert.match(landing, /name="q"/);
  assert.match(landing, /name="month"/);
  assert.match(landing, /name="province"/);
  assert.match(landing, /name="when"/);
  assert.match(landing, /query\.showAll/);
  assert.match(landing, /show: "all"/);
  assert.match(landing, /query\.archiveAll/);
  assert.match(landing, /\/concentraciones-moteras-este-fin-de-semana/);
  assert.match(landing, /model\.monthCounts\.map/);
  assert.match(landing, /model\.territories\.map/);
  assert.match(landing, /model\.provinceCounts\.map/);
  assert.match(landing, /event\.city, event\.province/);
  assert.match(landing, /MotorcycleConcentrationsArchiveDetails/);
  assert.match(landing, /¿Organizas una concentración motera\?/);
  assert.match(landing, /page\.relatedLinks\.map/);
});

test("la vista V2 mantiene los identificadores de analítica y límites visuales de 2026", () => {
  const landing = source("components/concentrations/MotorcycleConcentrationsLandingV2.tsx");
  const form = source("components/concentrations/MotorcycleConcentrationsFilterForm.tsx");
  const archive = source("components/concentrations/MotorcycleConcentrationsArchiveDetails.tsx");
  const css = source("components/concentrations/MotorcycleConcentrationsLandingV2.module.css");
  assert.match(landing, /MOTORCYCLE_DESKTOP_LIMIT/);
  assert.match(landing, /MOTORCYCLE_MOBILE_LIMIT/);
  assert.match(archive, /open_motorcycle_concentrations_archive/);
  assert.match(form, /filter_motorcycle_concentrations/);
  assert.match(landing, /analyticsSource=\{isHistoricalLanding \? analyticsSource : undefined\}/);
  assert.match(css, /\.mobileInitialHidden/);
  assert.match(css, /@media \(max-width: 700px\)/);
  assert.match(css, /\.monthLinks/);
  assert.doesNotMatch(landing, /RegionalTrackedDetails|ConceptStaticHeader|ConceptFooter|RegionalEventCard/);
});

test("compatibilidad anual con ruta 2027 aislada y rutas vecinas intactas", () => {
  const analytics = source("components/concentrations/MotorcycleConcentrationsAnalytics.tsx");
  assert.match(analytics, /concentraciones_moteras_\$\{year\}/);
  assert.match(analytics, /\[year\]/);
  assert.match(source("app/motoalmuerzos-2026/page.tsx"), /motoalmuerzos-2026/);
  assert.match(source("app/concentraciones-moteras-este-fin-de-semana/page.tsx"), /concentraciones-moteras-este-fin-de-semana/);
  assert.equal(existsSync(resolve(root, "app/concentraciones-moteras-2027/page.tsx")), true);
});
