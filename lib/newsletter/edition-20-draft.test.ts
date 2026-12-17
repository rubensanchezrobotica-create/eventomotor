import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import sharp from "sharp";
import { NEWSLETTER_EDITION_20_CAMPAIGN_KEY, NEWSLETTER_EDITION_20_SUBJECT, NEWSLETTER_EDITION_20_OFFICIAL_GUADALAJARA_URL } from "./edition-20-editorial";
import { EDITION_20_DOCUMENT_ROOT, EDITION_20_PUBLIC_ROOT, EDITION_20_IMAGE_PLAN, EDITION_20_OFFICIAL_LOGO_SHA256, calculateEdition20Identity, calculateEdition20Renders, sha256Edition20, validateEdition20SourceIntegrity, type Edition20Asset } from "./edition-20-content";
import { NEWSLETTER_EDITION_20_CAPACITY_POLICY, NEWSLETTER_EDITION_20_WORKFLOW_PROTOCOL, newsletterEdition20CampaignIdentity } from "./edition-20-campaign";
import { NEWSLETTER_EDITION_20_CANONICAL_UNSUBSCRIBE_URL, renderEdition20Draft, renderEdition20Sendable } from "./edition-20-render";
import { newsletterEdition20ContentVariantForRegion } from "./edition-20-territorial";
import { executeNewsletterEdition20TestSend, NEWSLETTER_EDITION_20_TEST_ARMED_VALUE, NEWSLETTER_EDITION_20_TEST_CONFIRM_PHRASE, NEWSLETTER_EDITION_20_TEST_RECIPIENT } from "./edition-20-test-send";

test("Ed20 opts into V3.1, preserving V3 capacity and the exact campaign subject", () => {
  assert.equal(NEWSLETTER_EDITION_20_CAMPAIGN_KEY, "agenda_motor_2026_12_17");
  assert.equal(NEWSLETTER_EDITION_20_SUBJECT, "Arguis, papanoeladas moteras y ocho horas en el Jarama");
  assert.equal(NEWSLETTER_EDITION_20_WORKFLOW_PROTOCOL, "newsletter-v3.1");
  assert.deepEqual(NEWSLETTER_EDITION_20_CAPACITY_POLICY, {version:"newsletter-v3", maxRecipients:2000});
  assert.equal(newsletterEdition20ContentVariantForRegion("comunidad-de-madrid"), "madrid");
  for (const region of ["madrid", "andalucia", "cataluna", null, undefined]) assert.equal(newsletterEdition20ContentVariantForRegion(region), "national");
});

test("regional cards stay exclusive, with one Jarama card and unchanged Pingüinos pricing in both variants", () => {
  for (const variant of ["national", "madrid"] as const) {
    const out = renderEdition20Draft(variant);
    for (const body of [out.html, out.text]) {
      assert.match(body, /Arguis/);
      assert.match(body, /41,10 €/);
      assert.match(body, /46,10 €/);
      assert.match(body, /siempre que queden plazas/);
      assert.match(body, /plazo anticipado ha terminado/);
      assert.equal(body.includes("Papanoelada de Llanes"), variant === "national");
      assert.equal(body.includes("La San Silvestre Endurera"), variant === "national");
      assert.equal(body.includes("Papanoelada de Alcorcón"), variant === "madrid");
      assert.equal(body.split("Descubrir la Winter Endurance").length - 1, 1);
      assert.equal(body.includes("el plazo de inscripción de pilotos ha terminado"), variant === "national");
      assert.doesNotMatch(body, /Zarzadilla|agenda_motor_2026_12_10|Retromóvil/);
    }
    assert.equal((out.html.match(/<img /g) ?? []).length, variant === "national" ? 6 : 5);
    assert.equal((out.html.match(/alt="Recreación editorial fotorrealista, no documental:/g) ?? []).length, variant === "national" ? 5 : 4);
    assert.match(out.html, /PREVIEW LOCAL/);
  }
  assert.throws(() => renderEdition20Draft("barcelona" as "national"), /inactive variant/);
});

test("national reuses the unchanged Madrid Jarama card and text, before the Pingüinos closing block", () => {
  const [national, madrid] = [renderEdition20Draft("national"), renderEdition20Draft("madrid")];
  const jaramaCard = (html: string) => html.match(
    /<tr><td style="padding:0 0 16px;"><table[^>]*><tr><td[^>]*><a[^>]*><img src="assets\/05-winter-endurance-jarama\.webp"[^]*?<\/td><\/tr><\/table><\/td><\/tr>/,
  )?.[0];
  const jaramaText = (body: string) => body.match(/^RESISTENCIA · MADRID\n[^]*?(?=\n\nPRÓXIMA CITA · VALLADOLID)/m)?.[0];
  const expectedCard = jaramaCard(madrid.html);
  const expectedText = jaramaText(madrid.text);
  assert.ok(expectedCard && expectedText);
  assert.equal(jaramaCard(national.html), expectedCard);
  assert.equal(jaramaText(national.text), expectedText);
  assert.ok(national.html.indexOf(expectedCard) < national.html.indexOf("Pingüinos 2027: el precio cambia el lunes"));
});

test("sendable projection personalizes exactly one unsubscribe and all links are explicit", () => {
  const tokenUrl = "https://www.eventomotor.com/newsletter/unsubscribe?token=" + "x".repeat(43);
  const uniqueTracked = new Set<string>();
  for (const variant of ["national", "madrid"] as const) {
    const canonical = renderEdition20Sendable(variant, NEWSLETTER_EDITION_20_CANONICAL_UNSUBSCRIBE_URL);
    const out = renderEdition20Sendable(variant, tokenUrl);
    assert.equal(out.html, canonical.html.replaceAll(NEWSLETTER_EDITION_20_CANONICAL_UNSUBSCRIBE_URL, tokenUrl));
    assert.equal(out.text, canonical.text.replaceAll(NEWSLETTER_EDITION_20_CANONICAL_UNSUBSCRIBE_URL, tokenUrl));
    for (const body of [out.html,out.text]) {
      assert.equal(body.split(tokenUrl).length,2);
      assert.doesNotMatch(body,/PREVIEW LOCAL|data:image|edition20-preview-token-fixture|src="assets\//);
    }
    const expectedImages = ["eventomotor-header.png", "01-arguis-hero.webp", ...(variant === "national" ? ["02-papanoelada-llanes.webp","03-san-silvestre-endurera.webp"] : ["04-papanoelada-alcorcon.webp"]), "05-winter-endurance-jarama.webp", "06-pinguinos-2027.webp"];
    assert.deepEqual([...out.html.matchAll(/<img src="([^"]+)"/g)].map(m=>m[1]), expectedImages.map(file=>"https://www.eventomotor.com/newsletter/2026-12-17/assets/"+file));
    const links = [...out.html.matchAll(/href="([^"]+)"/g)].map(m=>new URL(m[1].replaceAll("&amp;","&")));
    const external = links.filter(u=>u.origin !== "https://www.eventomotor.com").map(u=>u.href);
    assert.deepEqual(external, variant === "national" ? [NEWSLETTER_EDITION_20_OFFICIAL_GUADALAJARA_URL, NEWSLETTER_EDITION_20_OFFICIAL_GUADALAJARA_URL] : []);
    for (const u of links.filter(u=>u.searchParams.has("utm_campaign"))) {
      assert.equal(u.origin,"https://www.eventomotor.com");
      assert.equal(u.searchParams.get("utm_campaign"),NEWSLETTER_EDITION_20_CAMPAIGN_KEY);
      assert.equal(u.searchParams.get("utm_source"),"la_agenda_motor");
      assert.equal(u.searchParams.get("utm_medium"),"email");
      assert.ok(u.searchParams.get("utm_content"));
      uniqueTracked.add(u.href);
    }
    assert.equal(links.length,variant === "national" ? 14 : 12);
  }
  assert.equal(uniqueTracked.size,6);
});

test("six original WebPs plus the two brand assets match exact bytes, dimensions and header opacity", async () => {
  const manifest: Edition20Asset[] = JSON.parse(await readFile(`${EDITION_20_DOCUMENT_ROOT}/asset-manifest.json`,"utf8"));
  assert.equal(manifest.length,8);
  assert.deepEqual(manifest.map(({file,width,height})=>({file,width,height})), EDITION_20_IMAGE_PLAN);
  assert.equal(new Set(manifest.map(asset => asset.sha256)).size,8);
  const expectedFiles = EDITION_20_IMAGE_PLAN.map(({file})=>file).sort();
  for (const dir of [`${EDITION_20_DOCUMENT_ROOT}/assets`,EDITION_20_PUBLIC_ROOT]) {
    assert.deepEqual((await readdir(dir)).sort(),expectedFiles);
  }
  for (const asset of manifest) {
    const bytes=await readFile(`${EDITION_20_DOCUMENT_ROOT}/assets/${asset.file}`);
    assert.deepEqual(bytes,await readFile(`${EDITION_20_PUBLIC_ROOT}/${asset.file}`));
    assert.equal(sha256Edition20(bytes),asset.sha256);
    assert.equal(bytes.length,asset.bytes);
    assert.ok(asset.bytes>0 && asset.bytes<=300_000);
    const [dimension,stats]=await Promise.all([sharp(bytes).metadata(),sharp(bytes).stats()]);
    assert.deepEqual([dimension.width,dimension.height,dimension.format],[asset.width,asset.height,asset.file.endsWith(".webp") ? "webp" : "png"]);
    if (asset.file==="eventomotor-header.png") assert.ok(stats.channels.length<4 || stats.channels[3].min===255);
    if (asset.file==="eventomotor-logo.png") assert.equal(asset.sha256,EDITION_20_OFFICIAL_LOGO_SHA256);
  }
});

test("both previews and canonical hashes reproduce; digest binds each variant, header, protocol", async () => {
  const manifest: Edition20Asset[] = JSON.parse(await readFile(`${EDITION_20_DOCUMENT_ROOT}/asset-manifest.json`,"utf8"));
  const candidate = JSON.parse(await readFile(`${EDITION_20_DOCUMENT_ROOT}/operational-identity-candidate.json`,"utf8"));
  const renders = calculateEdition20Renders();
  assert.equal(candidate.status,"NOT_APPROVED_FOR_PRODUCTION");
  assert.equal(candidate.workflowProtocol,NEWSLETTER_EDITION_20_WORKFLOW_PROTOCOL);
  assert.deepEqual(candidate.renders,renders);
  assert.deepEqual(candidate.identity,calculateEdition20Identity(manifest,renders));
  assert.notEqual(calculateEdition20Identity([{...manifest[0],bytes:manifest[0].bytes+1}],renders).contentManifestDigest,candidate.identity.contentManifestDigest);
  assert.notEqual(calculateEdition20Identity(manifest,{...renders,madrid:{...renders.madrid,html:sha256Edition20("modified")}}).contentManifestDigest,candidate.identity.contentManifestDigest);
  for (const variant of ["national","madrid"] as const) {
    const draft = renderEdition20Draft(variant);
    assert.equal(await readFile(`${EDITION_20_DOCUMENT_ROOT}/preview-${variant}-draft.html`,"utf8"),draft.html);
    assert.equal(await readFile(`${EDITION_20_DOCUMENT_ROOT}/preview-${variant}-draft.txt`,"utf8"),draft.text);
  }
});

test("V3.1 SQL candidate is reproducible and starts with an unconditional abort, never executed", async () => {
  const candidate = JSON.parse(await readFile(`${EDITION_20_DOCUMENT_ROOT}/operational-identity-candidate.json`,"utf8"));
  const sql = await readFile(`${EDITION_20_DOCUMENT_ROOT}/edition-20-rpc-candidate.sql.template`,"utf8");
  const {renderV3Sql} = await import("../../scripts/newsletter-operator/render-v3-sql.mjs");
  const generated = await renderV3Sql(candidate);
  const guard = "do $$ begin raise exception 'ED20_CANDIDATE_ONLY_DO_NOT_INSTALL'; end; $$;";
  assert.match(sql,/begin;\s+do \$\$ begin raise exception 'ED20_CANDIDATE_ONLY_DO_NOT_INSTALL'; end; \$\$;/);
  assert.equal(sql.replace("\n\n"+guard,""),generated);
  assert.ok(sql.includes(candidate.identity.contentManifestDigest));
  for (const op of ["preview","prepare","audit","start_send"]) assert.ok(sql.includes(`public.${op}_newsletter_campaign_edition_20`));
  assert.match(sql,/claim_newsletter_campaign_delivery_edition_20/);
  assert.match(sql,/audience_digest/);
  assert.match(sql,/gmail_approved_at/);
  assert.doesNotMatch(sql,/edition_19|agenda_motor_2026_12_10|@@/);
});

test("inactive seal blocks campaign and protected Gmail before any provider call", async () => {
  const source = {assetManifest:"[]",assets:{}};
  assert.throws(newsletterEdition20CampaignIdentity,/edition_20_not_sealed/);
  assert.throws(()=>validateEdition20SourceIntegrity(source),/edition_20_not_sealed/);
  let calls=0;
  const options = {
    request:{send:true,to:NEWSLETTER_EDITION_20_TEST_RECIPIENT,confirmTo:NEWSLETTER_EDITION_20_TEST_RECIPIENT,confirmPhrase:NEWSLETTER_EDITION_20_TEST_CONFIRM_PHRASE,variant:"madrid"},
    source,
    sender:"La Agenda Motor · EventoMotor <agenda@news.eventomotor.com>",
    replyTo:"info@eventomotor.com",
    environment:{armed:NEWSLETTER_EDITION_20_TEST_ARMED_VALUE,mailTransport:"resend",newsletterMode:"test",recipientAllowlist:NEWSLETTER_EDITION_20_TEST_RECIPIENT},
    clientFactory:()=>{calls++;throw new Error("forbidden mock");}
  };
  await assert.rejects(executeNewsletterEdition20TestSend(options),/edition_20_not_sealed/);
  await assert.rejects(executeNewsletterEdition20TestSend({...options,request:{...options.request,variant:"national"}}),/variant_not_allowed/);
  await assert.rejects(executeNewsletterEdition20TestSend({...options,request:{...options.request,confirmPhrase:"SEND-EDITION-19-TEST"}}),/confirmation_phrase_invalid/);
  await assert.rejects(executeNewsletterEdition20TestSend({...options,environment:{...options.environment,ci:"true"}}),/ci_blocked/);
  assert.equal(calls,0);
});
