import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";
import sharp from "sharp";

import {
  NEWSLETTER_EDITION_18_CAMPAIGN_KEY,
  NEWSLETTER_EDITION_18_EVENTS,
  NEWSLETTER_EDITION_18_PLANNED_IMAGES,
  NEWSLETTER_EDITION_18_PREHEADER,
  NEWSLETTER_EDITION_18_SUBJECT,
  edition18TrackedUrl,
} from "./edition-18-editorial";
import { renderEdition18Draft, renderEdition18Sendable } from "./edition-18-render";
import {
  NEWSLETTER_EDITION_18_TERRITORIAL_MODULES,
  newsletterEdition18ContentVariantForRegion,
} from "./edition-18-territorial";

const root = resolve("docs/newsletter/ediciones/2026-12-03");
const national = renderEdition18Draft("national");
const madrid = renderEdition18Draft("madrid");
const digest = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");

test("Ed18 draft identity and six distinct editorial image slots", () => {
  assert.equal(NEWSLETTER_EDITION_18_CAMPAIGN_KEY, "agenda_motor_2026_12_03");
  assert.equal(NEWSLETTER_EDITION_18_EVENTS.length, 5);
  assert.equal(NEWSLETTER_EDITION_18_PLANNED_IMAGES.length, 6);
  assert.equal(new Set(NEWSLETTER_EDITION_18_PLANNED_IMAGES.map(({ file }) => file)).size, 6);
  assert.equal(NEWSLETTER_EDITION_18_PLANNED_IMAGES[0]?.width, 1200);
  assert.equal(NEWSLETTER_EDITION_18_PLANNED_IMAGES[0]?.height, 675);
  assert.ok(NEWSLETTER_EDITION_18_PLANNED_IMAGES.slice(1).every(({ width, height }) => width === 800 && height === 500));
});

test("Madrid alone selects Expo Camper; all other regions fall back to national", () => {
  assert.equal(newsletterEdition18ContentVariantForRegion("comunidad-de-madrid"), "madrid");
  for (const value of [null, undefined, "", "galicia", "cataluna", "andalucia", "unknown"]) {
    assert.equal(newsletterEdition18ContentVariantForRegion(value), "national");
  }
  assert.equal(Object.keys(NEWSLETTER_EDITION_18_TERRITORIAL_MODULES).length, 1);
  assert.equal((national.html.match(/Lo próximo cerca de ti/g) ?? []).length, 0);
  assert.equal((madrid.html.match(/Lo próximo cerca de ti/g) ?? []).length, 1);
  assert.equal((national.html.match(/Un puente para viajar sobre ruedas/g) ?? []).length, 0);
  assert.equal((madrid.html.match(/Un puente para viajar sobre ruedas/g) ?? []).length, 1);
  assert.equal((madrid.html.match(/Feria · Madrid/g) ?? []).length, 1);
});

test("copy, dates and reservation do not leak Ed17", () => {
  for (const output of [national, madrid]) {
    assert.ok(output.html.includes(NEWSLETTER_EDITION_18_SUBJECT));
    assert.ok(output.html.includes(NEWSLETTER_EDITION_18_PREHEADER));
    assert.ok(output.text.includes("EDICIÓN 18\n4–6 DICIEMBRE 2026"));
    assert.ok(output.html.includes('alt="EventoMotor · La Agenda Motor · Edición 18 · 4–6 diciembre 2026"'));
    assert.ok(!output.text.includes("EDICIÓN 18\n3 DICIEMBRE 2026"));
    assert.ok(output.html.includes("acceso gratuito para el público"));
    assert.ok(output.html.includes("52 marcas oficiales"));
    assert.ok(output.html.includes("78,84 kilómetros"));
    assert.ok(output.html.includes("Reserva fecha · Clásicos"));
    assert.ok(output.html.includes("11–13 diciembre"));
    assert.ok(!/EDICIÓN 17|2026-11-26|X-Trial: equilibrio|MotoGP baja el telón/.test(output.html + output.text));
    assert.ok(!output.html.includes("inscripciones abiertas"));
  }
});

test("all image bytes match the eight-entry draft manifest", () => {
  const manifest = JSON.parse(readFileSync(resolve(root, "asset-manifest.json"), "utf8")) as Array<{
    file: string; width: number; height: number; bytes: number; sha256: string;
  }>;
  assert.equal(manifest.length, 8);
  assert.deepEqual(readdirSync(resolve(root, "assets")).sort(), manifest.map(({ file }) => file).sort());
  for (const entry of manifest) {
    const bytes = readFileSync(resolve(root, "assets", entry.file));
    assert.equal(bytes.byteLength, entry.bytes, entry.file);
    assert.equal(digest(bytes), entry.sha256, entry.file);
  }
  for (const output of [national, madrid]) {
    const images = [...output.html.matchAll(/<img src="assets\/([^"]+)"/g)].map((match) => match[1]);
    assert.equal(images[0], "eventomotor-header.png");
    assert.deepEqual(images.slice(1), NEWSLETTER_EDITION_18_PLANNED_IMAGES.slice(0, 5).map(({ file }) => file).concat(
      output === madrid ? ["06-madrid-expo-camper.webp"] : [],
    ));
    assert.ok(output.html.includes("Recreación editorial fotorrealista generada mediante IA"));
    assert.ok(output.html.includes("no es una fotografía documental"));
  }
});

test("asset dimensions, header opacity and official logo match the approved shape", async () => {
  const manifest = JSON.parse(readFileSync(resolve(root, "asset-manifest.json"), "utf8")) as Array<{
    file: string; width: number; height: number; sha256: string;
  }>;
  for (const entry of manifest) {
    const bytes = readFileSync(resolve(root, "assets", entry.file));
    const metadata = await sharp(bytes).metadata();
    assert.equal(metadata.width, entry.width, entry.file);
    assert.equal(metadata.height, entry.height, entry.file);
  }
  const header = readFileSync(resolve(root, "assets/eventomotor-header.png"));
  const headerStats = await sharp(header).stats();
  assert.ok(headerStats.channels.length < 4 || headerStats.channels[3].min === 255);
  assert.equal(digest(header), "72420e7782368d46f3cd6818d289f20c479c785a7924ec4fc2e09ed4eb59a7d9");
  assert.equal(manifest.find(({ file }) => file === "eventomotor-logo.png")?.sha256,
    "d68c8763f1651d942736399bd19d81390b54a7df9e3460a4841c48b752d8ccbc");
});

test("photorealistic package bytes are preserved under the documented local mapping", () => {
  const packageManifest = JSON.parse(readFileSync(resolve(root, "photorealistic-package-manifest.json"), "utf8")) as {
    assets: Array<{ source: string; file: string; bytes: number; sha256: string }>;
  };
  assert.equal(packageManifest.assets.length, 6);
  assert.equal(new Set(packageManifest.assets.map(({ source }) => source)).size, 6);
  assert.equal(new Set(packageManifest.assets.map(({ file }) => file)).size, 6);
  for (const entry of packageManifest.assets) {
    const bytes = readFileSync(resolve(root, "assets", entry.file));
    assert.equal(bytes.byteLength, entry.bytes, entry.file);
    assert.equal(digest(bytes), entry.sha256, entry.file);
  }
});

test("CTA UTM, legal footer and preview-only warning preserve Ed17 conventions", () => {
  const events = [...NEWSLETTER_EDITION_18_EVENTS, NEWSLETTER_EDITION_18_TERRITORIAL_MODULES["comunidad-de-madrid"]];
  for (const event of events) {
    const url = new URL(edition18TrackedUrl(event.url, event.utmContent));
    assert.equal(url.origin, "https://www.eventomotor.com");
    assert.equal(url.searchParams.get("utm_source"), "la_agenda_motor");
    assert.equal(url.searchParams.get("utm_medium"), "email");
    assert.equal(url.searchParams.get("utm_campaign"), NEWSLETTER_EDITION_18_CAMPAIGN_KEY);
    assert.equal(url.searchParams.get("utm_content"), event.utmContent);
  }
  for (const output of [national, madrid]) {
    assert.ok(output.html.includes("max-width:700px"));
    assert.ok(output.html.includes("/privacidad"));
    assert.ok(output.html.includes("/aviso-legal"));
    assert.ok(output.html.includes("edition18-preview-token-fixture-000000000000"));
    assert.ok(output.html.includes("SELLO PENDIENTE · NO ENVIAR"));
    assert.ok(output.text.includes("Darme de baja:"));
  }
  assert.throws(() => renderEdition18Draft("unknown" as "national"), /inactive content variant/);
  assert.throws(() => renderEdition18Draft("national", "planned-url" as "review-local"), /inactive asset mode/);
});

test("sendable projection personalizes unsubscribe and removes local-only artifacts", () => {
  const personalized = "https://www.eventomotor.com/newsletter/unsubscribe?token=recipient-specific-value";
  const rendered = renderEdition18Sendable("madrid", personalized);
  assert.ok(rendered.html.includes(personalized.replaceAll("&", "&amp;")));
  assert.ok(rendered.text.includes(personalized));
  assert.ok(!/PREVIEW LOCAL|edition18-preview-token-fixture|src="assets\//.test(rendered.html + rendered.text));
  assert.ok(rendered.html.includes("https://www.eventomotor.com/newsletter/2026-12-03/assets/"));
});

test("saved HTML/TXT and candidate hashes reproduce exactly from draft bytes", () => {
  const hashes = JSON.parse(readFileSync(resolve(root, "render-hashes-candidate.json"), "utf8"));
  for (const [variant, output] of [["national", national], ["madrid", madrid]] as const) {
    for (const format of ["html", "text"] as const) {
      const filename = `preview-${variant}-draft.${format === "text" ? "txt" : "html"}`;
      const rendered = output[format];
      assert.equal(readFileSync(resolve(root, filename), "utf8").replaceAll("\r\n", "\n"), rendered, filename);
      assert.equal(digest(rendered), hashes[`${format}_${variant}_sha256`], filename);
    }
  }
  const assetManifest = JSON.parse(readFileSync(resolve(root, "asset-manifest.json"), "utf8"));
  assert.equal(digest(JSON.stringify(assetManifest)), hashes.asset_manifest_digest_candidate);
});
