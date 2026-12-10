import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import sharp from "sharp";
import { calculateEdition19Identity, calculateEdition19Renders, EDITION_19_DOCUMENT_ROOT, EDITION_19_IMAGE_PLAN, EDITION_19_OFFICIAL_LOGO_SHA256, EDITION_19_PUBLIC_ROOT, sha256Edition19, validateEdition19SourceIntegrity, type Edition19Asset } from "./edition-19-content";
import { NEWSLETTER_EDITION_19_CAPACITY_POLICY, newsletterEdition19CampaignIdentity } from "./edition-19-campaign";
import { NEWSLETTER_EDITION_19_CAMPAIGN_KEY, NEWSLETTER_EDITION_19_EVENTS, NEWSLETTER_EDITION_19_PREHEADER, NEWSLETTER_EDITION_19_SUBJECT } from "./edition-19-editorial";
import { renderEdition19Draft, renderEdition19Sendable, NEWSLETTER_EDITION_19_CANONICAL_UNSUBSCRIBE_URL } from "./edition-19-render";
import { newsletterEdition19ContentVariantForRegion } from "./edition-19-territorial";
import { executeNewsletterEdition19TestSend, NEWSLETTER_EDITION_19_TEST_ARMED_VALUE, NEWSLETTER_EDITION_19_TEST_CONFIRM_PHRASE, NEWSLETTER_EDITION_19_TEST_RECIPIENT } from "./edition-19-test-send";

test("Ed19 has the reviewed event set, campaign key, coverage dates and V3 only", () => {
  assert.equal(NEWSLETTER_EDITION_19_CAMPAIGN_KEY, "agenda_motor_2026_12_10");
  assert.equal(NEWSLETTER_EDITION_19_SUBJECT, "Retromóvil, Winter MotorLand y un fin de semana de competición");
  assert.deepEqual(NEWSLETTER_EDITION_19_CAPACITY_POLICY, { version: "newsletter-v3", maxRecipients: 2_000 });
  assert.equal(NEWSLETTER_EDITION_19_EVENTS.length, 5);
  assert.equal(NEWSLETTER_EDITION_19_EVENTS[3].url, "https://www.eventomotor.com/evento/subida-al-garbi-2026-12-12");
  assert.match(NEWSLETTER_EDITION_19_EVENTS[4].url, /2026-12-13$/);
  assert.match(NEWSLETTER_EDITION_19_EVENTS[4].meta, /^Domingo 13 diciembre/);
  assert.match(renderEdition19Draft("national").text, /11–13 DICIEMBRE 2026/);
  assert.equal(new Set(EDITION_19_IMAGE_PLAN.map(({ file }) => file)).size, 8);
});

test("regional module appears only in Madrid and owns both real links", () => {
  assert.equal(newsletterEdition19ContentVariantForRegion("comunidad-de-madrid"), "madrid");
  for (const slug of [null, undefined, "", "madrid", "andalucia", "cataluna", "comunidad-valenciana", "galicia", "unknown"]) {
    assert.equal(newsletterEdition19ContentVariantForRegion(slug), "national");
  }
  for (const variant of ["national", "madrid"] as const) {
    const render = renderEdition19Draft(variant);
    for (const body of [render.html, render.text]) {
      assert.equal(body.includes("villanueva-pardillo-sabado-2026-12-12"), variant === "madrid");
      assert.equal(body.includes("villanueva-pardillo-domingo-2026-12-13"), variant === "madrid");
      assert.doesNotMatch(body, /agenda_motor_2026_12_03|4–6 diciembre 2026/i);
    }
    assert.equal((render.html.match(/Lo próximo cerca de ti/g) ?? []).length, Number(variant === "madrid"));
  }
});

test("sendable projection keeps first-party UTM, absolute assets and one personalized unsubscribe", () => {
  const unsubscribe = "https://www.eventomotor.com/newsletter/unsubscribe?token=" + "x".repeat(43);
  for (const variant of ["national", "madrid"] as const) {
    const out = renderEdition19Sendable(variant, unsubscribe);
    assert.doesNotMatch(out.html, /PREVIEW LOCAL|data-asset-pending|src="assets\//);
    assert.equal(out.html.split(unsubscribe).length, 2);
    assert.equal(out.text.split(unsubscribe).length, 2);
    assert.ok(!out.html.includes(NEWSLETTER_EDITION_19_CANONICAL_UNSUBSCRIBE_URL));
    const images = [...out.html.matchAll(/<img src="([^"]+)"/g)].map((m) => m[1]);
    assert.equal(images.length, variant === "madrid" ? 7 : 6);
    assert.ok(images.every((x) => x.startsWith("https://www.eventomotor.com/newsletter/2026-12-10/assets/")));
    const tracked = [...out.html.matchAll(/href="([^"]+utm_campaign[^"]+)"/g)].map((m) => new URL(m[1].replaceAll("&amp;", "&")));
    assert.equal(new Set(tracked.map((x) => x.pathname)).size, variant === "madrid" ? 8 : 6);
    for (const target of tracked) {
      assert.equal(target.origin, "https://www.eventomotor.com");
      assert.equal(target.searchParams.get("utm_campaign"), NEWSLETTER_EDITION_19_CAMPAIGN_KEY);
      assert.equal(target.searchParams.get("utm_source"), "la_agenda_motor");
      assert.equal(target.searchParams.get("utm_medium"), "email");
      assert.ok(target.searchParams.get("utm_content"));
    }
  }
});

test("review header is opaque 1240×200, official logo exact, candidate render hashes reproducible", async () => {
  const header = await readFile(`${EDITION_19_DOCUMENT_ROOT}/assets/eventomotor-header.png`);
  const logo = await readFile(`${EDITION_19_DOCUMENT_ROOT}/assets/eventomotor-logo.png`);
  const [dimensions, stats] = await Promise.all([sharp(header).metadata(), sharp(header).stats()]);
  assert.deepEqual([dimensions.width, dimensions.height, dimensions.format], [1240, 200, "png"]);
  assert.ok(stats.channels.length < 4 || stats.channels[3].min === 255);
  assert.equal(sha256Edition19(logo), EDITION_19_OFFICIAL_LOGO_SHA256);
  const candidate = JSON.parse(await readFile(`${EDITION_19_DOCUMENT_ROOT}/render-hashes-candidate.json`, "utf8"));
  assert.equal(candidate.status, "CANDIDATE_ONLY_SEAL_CLOSED");
  assert.deepEqual(candidate.missing, []);
  assert.deepEqual(candidate.renders, calculateEdition19Renders());
});

test("the eight public assets are byte-identical to the review assets and bound to the candidate", async () => {
  const manifest: Edition19Asset[] = JSON.parse(await readFile(`${EDITION_19_DOCUMENT_ROOT}/asset-manifest.json`, "utf8"));
  const expectedFiles = EDITION_19_IMAGE_PLAN.map(({ file }) => file).sort();
  for (const dir of [`${EDITION_19_DOCUMENT_ROOT}/assets`, EDITION_19_PUBLIC_ROOT]) {
    assert.deepEqual((await readdir(dir)).sort(), expectedFiles);
  }
  assert.deepEqual(manifest.map(({ file, width, height }) => ({ file, width, height })), EDITION_19_IMAGE_PLAN);
  const hash = (bytes: string | Buffer) => createHash("sha256").update(bytes).digest("hex");
  for (const { file, width, height, bytes, sha256 } of manifest) {
    const [review, published] = await Promise.all([
      readFile(`${EDITION_19_DOCUMENT_ROOT}/assets/${file}`), readFile(`${EDITION_19_PUBLIC_ROOT}/${file}`),
    ]);
    assert.deepEqual(review, published);
    assert.equal(published.length, bytes);
    assert.equal(hash(published), sha256);
    const image = await sharp(published).metadata();
    assert.deepEqual([image.width, image.height, image.format], [width, height, file.endsWith(".png") ? "png" : "webp"]);
    assert.equal(image.pages ?? 1, 1);
  }

  const renders = calculateEdition19Renders();
  const digest = hash(JSON.stringify({
    editionKey: NEWSLETTER_EDITION_19_CAMPAIGN_KEY,
    subject: NEWSLETTER_EDITION_19_SUBJECT,
    preheader: NEWSLETTER_EDITION_19_PREHEADER,
    capacityPolicy: { version: "newsletter-v3", maxRecipients: 2_000 },
    variantMap: { default: "national", "comunidad-de-madrid": "madrid" },
    assets: manifest,
    renders,
  }));
  const candidate = JSON.parse(await readFile(`${EDITION_19_DOCUMENT_ROOT}/operational-identity-candidate.json`, "utf8"));
  assert.equal(candidate.status, "NOT_APPROVED_FOR_PRODUCTION");
  assert.deepEqual(candidate.identity, calculateEdition19Identity(manifest, renders));
  assert.equal(candidate.identity.contentManifestDigest, digest);
  assert.notEqual(calculateEdition19Identity([{ ...manifest[0], bytes: manifest[0].bytes + 1 }, ...manifest.slice(1)], renders).contentManifestDigest, digest);
  assert.notEqual(calculateEdition19Identity(manifest, { ...renders, madrid: { ...renders.madrid, html: hash("modified") } }).contentManifestDigest, digest);
});

test("the Ed19 SQL artifact aborts before any DDL in an isolated database", async () => {
  const { PGlite } = await import("@electric-sql/pglite");
  const sql = await readFile(`${EDITION_19_DOCUMENT_ROOT}/edition-19-rpc-candidate.sql.template`, "utf8");
  const candidate = JSON.parse(await readFile(`${EDITION_19_DOCUMENT_ROOT}/operational-identity-candidate.json`, "utf8"));
  assert.ok(sql.includes(candidate.identity.contentManifestDigest));
  assert.match(sql, /begin;\s+do \$\$ begin raise exception 'ED19_CANDIDATE_ONLY_DO_NOT_INSTALL'; end; \$\$;/);
  const db = new PGlite();
  try {
    await assert.rejects(db.exec(sql), /ED19_CANDIDATE_ONLY_DO_NOT_INSTALL/);
    await db.exec("rollback");
    const { rows } = await db.query("select proname from pg_proc where proname like '%edition_19%'");
    assert.deepEqual(rows, []);
  } finally { await db.close(); }
});

test("V3 SQL generator binds Ed19 to 2,000, exact identity and four protected operation signatures without touching Supabase", async () => {
  const { renderV3Sql } = await import("../../scripts/newsletter-operator/render-v3-sql.mjs");
  // Deliberately artificial hashes; no file is written and no SQL is executed by this test.
  const identity = calculateEdition19Identity(EDITION_19_IMAGE_PLAN.map((entry) => ({ ...entry, bytes: 42, sha256: "a".repeat(64) })));
  const sql = await renderV3Sql({ edition: 19, identity, capacityPolicy: NEWSLETTER_EDITION_19_CAPACITY_POLICY });
  assert.ok(sql.includes(identity.contentManifestDigest));
  assert.match(sql, /v_preflight\.eligible_count not between 1 and 2000/);
  assert.match(sql, /v_audit\.delivery_count not between 1 and 2000/);
  for (const op of ["preview", "prepare", "audit", "start_send"]) assert.ok(sql.includes(`public.${op}_newsletter_campaign_edition_19`));
  assert.doesNotMatch(sql, /edition_18|agenda_motor_2026_12_03|@@/);
});

test("unapproved seal stops both production identity and mock-provider test before side effects", async () => {
  const source = { assetManifest: "[]", assets: {} };
  assert.throws(newsletterEdition19CampaignIdentity, /edition_19_not_sealed/);
  assert.throws(() => validateEdition19SourceIntegrity(source), /edition_19_not_sealed/);
  let calls = 0;
  const base = {
    request: { send: true, to: NEWSLETTER_EDITION_19_TEST_RECIPIENT, confirmTo: NEWSLETTER_EDITION_19_TEST_RECIPIENT, confirmPhrase: NEWSLETTER_EDITION_19_TEST_CONFIRM_PHRASE, variant: "madrid" },
    source,
    sender: "La Agenda Motor · EventoMotor <agenda@news.eventomotor.com>",
    replyTo: "info@eventomotor.com",
    environment: { armed: NEWSLETTER_EDITION_19_TEST_ARMED_VALUE, mailTransport: "resend", newsletterMode: "test", recipientAllowlist: NEWSLETTER_EDITION_19_TEST_RECIPIENT },
    clientFactory: () => { calls++; throw new Error("forbidden mock"); },
  };
  await assert.rejects(executeNewsletterEdition19TestSend(base), /edition_19_not_sealed/);
  await assert.rejects(executeNewsletterEdition19TestSend({ ...base, request: { ...base.request, confirmPhrase: "SEND-EDITION-18-TEST" } }), /confirmation_phrase_invalid/);
  assert.equal(calls, 0);
});
