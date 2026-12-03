import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { calculateNewsletterEdition18Candidate } from "./edition-18-candidate";
import { assertEdition18SealReady, NEWSLETTER_EDITION_18_RENDER_SHA256, NEWSLETTER_EDITION_18_CONTENT_MANIFEST_SHA256, newsletterEdition18ContentManifestDigest, prepareEdition18Content } from "./edition-18-content";
import { renderEdition18Draft, renderEdition18Sendable, NEWSLETTER_EDITION_18_CANONICAL_UNSUBSCRIBE_URL } from "./edition-18-render";
import { createEdition18MockSeal } from "./edition-18-test-fixture";

const root = "docs/newsletter/ediciones/2026-12-03/";
const expected = {
  national: { html: "2dd39edd26652a71737ae5792596a1648ae3aec697001e2d81d293c2edf3e6b5", text: "00ddb1a2b3f3dbbba8d2d0e5a472a1e52081c5e22f75a387bd05af8d1c3480e4" },
  madrid: { html: "d629bca5a1c7fc65f03e8312772a75b00dddba9fcdb3b74514f8c192a82939df", text: "5b7f888361d5cf00bae2937c1ba12f0fef66ebdbb693a9d1e90ac270d70304f0" },
};
const expectedDigest = "84b3603f04848d94d2412d13b3362c8e98c687faa6f3ee5a5ed70bf6010676ca";
const sha = (value: string | Uint8Array) => createHash("sha256").update(value).digest("hex");
const source = () => {
  const assetManifest = readFileSync(root + "asset-manifest.json", "utf8");
  const assets = JSON.parse(assetManifest) as Array<{ file: string }>;
  return { assetManifest, assets: Object.fromEntries(assets.map(({ file }) => [file, readFileSync(root + "assets/" + file)])) };
};

test("Ed18 candidate hashes reproduce from canonical outputs, not draft preview hashes", async () => {
  const candidate = await calculateNewsletterEdition18Candidate();
  assert.deepEqual(candidate.manifest.renders, expected);
  assert.equal(candidate.contentManifestDigest, expectedDigest);
  assert.match(candidate.contentManifestDigest, /^[a-f0-9]{64}$/);
  assert.equal(candidate.assetManifestDigest, "c175dc0c3ad4660a48e82d1b629258f1cc7a04e5ed5da7fabcc294bdb9fccbfe");
  const stored = JSON.parse(readFileSync(root + "operational-identity-candidate.json", "utf8"));
  const { outputs, ...identity } = candidate;
  assert.deepEqual(stored, identity);
  for (const variant of ["national", "madrid"] as const) {
    for (const format of ["html", "text"] as const) {
      const bytes = readFileSync(root + `operational-${variant}-candidate.${format === "text" ? "txt" : "html"}`);
      assert.equal(bytes.toString("utf8").replaceAll("\r\n", "\n"), outputs[variant][format]);
      assert.equal(sha(outputs[variant][format]), expected[variant][format]);
    }
    assert.ok(!outputs[variant].html.includes("PREVIEW LOCAL"));
    assert.ok(!outputs[variant].html.includes('src="assets/'));
    assert.equal((outputs[variant].html.match(/Lo próximo cerca de ti/g) ?? []).length, variant === "madrid" ? 1 : 0);
    assert.equal(outputs[variant].html.includes("Un puente para viajar sobre ruedas"), variant === "madrid");
    assert.notEqual(sha(outputs[variant].html), sha(renderEdition18Draft(variant).html));
  }
});

test("Ed18 operational serialization has explicit field order, UTF-8 and independent digest", async () => {
  const c = await calculateNewsletterEdition18Candidate();
  const renders = Object.fromEntries(["national", "madrid"].map(variant => [variant, {
    html: sha(readFileSync(root + `operational-${variant}-candidate.html`, "utf8").replaceAll("\r\n", "\n")),
    text: sha(readFileSync(root + `operational-${variant}-candidate.txt`, "utf8").replaceAll("\r\n", "\n")),
  }]));
  const independent = {
    editionKey: "agenda_motor_2026_12_03",
    subject: "EnduRoc llega a Les Comes: rally en Tenerife y motor en València",
    preheader: "Karting en Chiva, clásicos a la vista y planes para el puente.",
    variantMap: { national: null, "comunidad-de-madrid": "madrid", cataluna: null, aragon: null, galicia: null, "sin-region": null, unknown: null },
    assets: JSON.parse(readFileSync(root + "asset-manifest.json", "utf8")),
    renders,
  };
  assert.deepEqual(Object.keys(c.manifest), ["editionKey", "subject", "preheader", "variantMap", "assets", "renders"]);
  assert.equal(sha(Buffer.from(JSON.stringify(independent), "utf8")), expectedDigest);
  assert.notEqual(c.assetManifestDigest, c.contentManifestDigest);
  assert.equal(createEdition18MockSeal().content.newsletterEdition18ContentManifestDigest(), expectedDigest);
});

test("Ed18 actual operational seal remains blocked even when a candidate exists", () => {
  assert.ok(Object.values(NEWSLETTER_EDITION_18_RENDER_SHA256).every(v => v.html === "0".repeat(64) && v.text === "0".repeat(64)));
  assert.equal(NEWSLETTER_EDITION_18_CONTENT_MANIFEST_SHA256, "0".repeat(64));
  assert.throws(assertEdition18SealReady, /edition_not_sealed/);
  assert.throws(newsletterEdition18ContentManifestDigest, /edition_not_sealed/);
  assert.throws(() => prepareEdition18Content(source(), "madrid", NEWSLETTER_EDITION_18_CANONICAL_UNSUBSCRIBE_URL), /edition_not_sealed/);
});

test("Ed18 mock seal rejects every altered render hash, digest and source asset", () => {
  for (const variant of ["national", "madrid"] as const) for (const format of ["html", "text"] as const) {
    const renders = structuredClone(expected);
    renders[variant][format] = "a".repeat(64);
    const fake = createEdition18MockSeal({ renders });
    assert.throws(() => fake.content.validateEdition18SourceIntegrity(source()), /content_manifest_digest_mismatch/);
  }
  assert.throws(() => createEdition18MockSeal({ digest: "b".repeat(64) }).content.validateEdition18SourceIntegrity(source()), /content_manifest_digest_mismatch/);
  const fake = createEdition18MockSeal();
  for (const file of Object.keys(source().assets)) {
    const changed = source();
    changed.assets[file][0] ^= 1;
    assert.throws(() => fake.content.validateEdition18SourceIntegrity(changed), /asset_digest_mismatch/);
  }
  const changed = source();
  const manifest = JSON.parse(changed.assetManifest);
  manifest[0].sha256 = "a".repeat(64);
  assert.throws(() => fake.content.validateEdition18SourceIntegrity({ ...changed, assetManifest: JSON.stringify(manifest) }), /asset_manifest_mismatch/);
});

test("Ed18 candidate identity changes for every asset/render/metadata mutation", async () => {
  const { manifest } = await calculateNewsletterEdition18Candidate();
  for (const entry of manifest.assets.keys()) {
    const changed = structuredClone(manifest);
    changed.assets[entry].sha256 = "a".repeat(64);
    assert.notEqual(sha(JSON.stringify(changed)), expectedDigest);
  }
  for (const variant of ["national", "madrid"] as const) for (const format of ["html", "text"] as const) {
    const changed = structuredClone(manifest);
    changed.renders[variant][format] = "a".repeat(64);
    assert.notEqual(sha(JSON.stringify(changed)), expectedDigest);
  }
  for (const field of ["subject", "preheader", "editionKey"] as const) {
    assert.notEqual(sha(JSON.stringify({ ...manifest, [field]: "altered" })), expectedDigest);
  }
});

test("Ed18 personalizes unsubscribe without changing editorial bytes or leaking canonical token", () => {
  const fake = createEdition18MockSeal();
  const unsubscribe = "https://www.eventomotor.com/newsletter/unsubscribe?token=ed18-isolated-recipient-fixture-000000000000";
  for (const variant of ["national", "madrid"] as const) {
    const personalized = fake.content.prepareEdition18Content(source(), variant, unsubscribe);
    const canonical = renderEdition18Sendable(variant, NEWSLETTER_EDITION_18_CANONICAL_UNSUBSCRIBE_URL);
    assert.equal(personalized.html, canonical.html.replace(NEWSLETTER_EDITION_18_CANONICAL_UNSUBSCRIBE_URL, unsubscribe));
    assert.equal(personalized.text, canonical.text.replace(NEWSLETTER_EDITION_18_CANONICAL_UNSUBSCRIBE_URL, unsubscribe));
    assert.ok(!personalized.html.includes("preview-token-fixture"));
  }
  assert.throws(() => fake.content.prepareEdition18Content(source(), "galicia" as "national", unsubscribe), /content_variant_invalid/);
  for (const invalid of [NEWSLETTER_EDITION_18_CANONICAL_UNSUBSCRIBE_URL, "https://example.com/newsletter/unsubscribe?token=wrong", unsubscribe + "&other=1"]) {
    assert.throws(() => fake.content.prepareEdition18Content(source(), "national", invalid), /unsubscribe_url_invalid|subscriber_unsubscribe_missing/);
  }
});
