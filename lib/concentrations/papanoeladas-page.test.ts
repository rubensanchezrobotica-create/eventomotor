import assert from "node:assert/strict";
import test from "node:test";
import {
  buildOpportunityMetadata,
  getOpportunityPage,
  OPPORTUNITY_PAGES,
} from "@/lib/opportunity-pages";

test("metadata anual, canonical y registro de sitemap son únicos", () => {
  const page = getOpportunityPage("papanoeladas-moteras-2026");
  assert.ok(page);
  assert.equal(OPPORTUNITY_PAGES.filter((candidate) => candidate.slug === page.slug).length, 1);
  const metadata = buildOpportunityMetadata(page);
  assert.deepEqual(metadata.title, {
    absolute: "Papanoeladas moteras 2026 en España: fechas y calendario | EventoMotor",
  });
  assert.equal(metadata.description, "Descubre las papanoeladas moteras de diciembre de 2026. Consulta fechas, ciudades, horarios, inscripciones y rutas solidarias en España.");
  assert.equal(metadata.alternates?.canonical, "https://www.eventomotor.com/papanoeladas-moteras-2026");
  assert.equal(page.h1, "Papanoeladas moteras 2026");
});

test("el enlazado editorial conserva 2026 y apunta a las fichas y recursos existentes", () => {
  const page = getOpportunityPage("papanoeladas-moteras-2026");
  const previous = getOpportunityPage("concentraciones-moteras-2026");
  assert.ok(page && previous);
  assert.ok(previous.relatedLinks.some((link) => link.href === "/papanoeladas-moteras-2026"));
  for (const href of ["/concentraciones-moteras-2026", "/concentraciones-moteras-2027", "/calendario", "/publicar-evento"]) {
    assert.ok(page.relatedLinks.some((link) => link.href === href), href);
  }
});
