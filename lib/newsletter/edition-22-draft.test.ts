import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import sharp from "sharp";
import { NEWSLETTER_EDITION_22_CAMPAIGN_KEY, NEWSLETTER_EDITION_22_SUBJECT } from "./edition-22-editorial";
import { EDITION_22_DOCUMENT_ROOT, EDITION_22_PUBLIC_ROOT, EDITION_22_IMAGE_PLAN, EDITION_22_OFFICIAL_LOGO_SHA256, calculateEdition22Identity, calculateEdition22Renders, sha256Edition22, validateEdition22SourceIntegrity, type Edition22Asset } from "./edition-22-content";
import { NEWSLETTER_EDITION_22_CAPACITY_POLICY, NEWSLETTER_EDITION_22_WORKFLOW_PROTOCOL, newsletterEdition22CampaignIdentity } from "./edition-22-campaign";
import { NEWSLETTER_EDITION_22_CANONICAL_UNSUBSCRIBE_URL, renderEdition22Draft, renderEdition22Sendable } from "./edition-22-render";
import { newsletterEdition22ContentVariantForRegion } from "./edition-22-territorial";
import { executeNewsletterEdition22TestSend, NEWSLETTER_EDITION_22_TEST_ARMED_VALUE, NEWSLETTER_EDITION_22_TEST_CONFIRM_PHRASE, NEWSLETTER_EDITION_22_TEST_RECIPIENT } from "./edition-22-test-send";

test("Ed22 identity and regional variants preserve subject, Friday date and V3.1",()=>{
 assert.equal(NEWSLETTER_EDITION_22_CAMPAIGN_KEY,"agenda_motor_2027_01_01");
 assert.equal(NEWSLETTER_EDITION_22_SUBJECT,"Arranca 2027: motos, clásicos y La Leyenda");
 assert.equal(NEWSLETTER_EDITION_22_WORKFLOW_PROTOCOL,"newsletter-v3.1");
 assert.deepEqual(NEWSLETTER_EDITION_22_CAPACITY_POLICY,{version:"newsletter-v3",maxRecipients:2000});
 assert.equal(newsletterEdition22ContentVariantForRegion("comunidad-de-madrid"),"madrid");
 for(const r of ["madrid","andalucia","cataluna",null,undefined])assert.equal(newsletterEdition22ContentVariantForRegion(r),"national");
});

test("same hero and closer, actual regional events and 1–3 January cover",()=>{
 for(const variant of ["national","madrid"] as const){
  const out=renderEdition22Draft(variant);
  for(const body of [out.html,out.text]){
    assert.match(body,/Las Castillas/);assert.match(body,/La Leyenda Continúa/);assert.match(body,/jueves 7, a las 00:00/);
    assert.equal(body.includes("Clásicos bajo las luces de Úbeda"),variant==="national");
    assert.equal(body.includes("Los primeros kilómetros del año en Cartagena"),variant==="national");
    assert.equal(body.includes("Operación Kilo"),variant==="madrid");
    assert.equal(body.includes("Un regalo para quien prefiere conducir"),variant==="madrid");
    assert.equal(body.includes("Domingo 3 enero · 09:00–14:00"),variant==="madrid");
    assert.doesNotMatch(body,/Próximas sesiones: 2 y 3 enero|agenda_motor_2026_12_31|18–20 diciembre/);
  }
  assert.equal((out.html.match(/<img /g)??[]).length,5);assert.match(out.html,/BORRADOR PARA REVISIÓN/);
 }
 assert.throws(()=>renderEdition22Draft("barcelona" as "national"),/inactive variant/);
});

test("sendable projection personalizes exactly one unsubscribe and all links are explicit",()=>{
 const tokenUrl="https://www.eventomotor.com/newsletter/unsubscribe?token="+"x".repeat(43); const tracked=new Set<string>();
 const external=new Set(["https://www.castillasavanza.com/cabalgatamotera/","https://www.turismodeubeda.com/evento/concentracion-de-coches-clasicos/","https://www.miclasico.com/calendario/concentraciones-de-coches/xii-encuentro-solidario-de-vehiculos-clasicos-e-historicos","https://jarama.org/particulares/cursos-de-conduccion/curso-de-perfeccionamiento"]);
 for(const variant of ["national","madrid"] as const){
  const canonical=renderEdition22Sendable(variant,NEWSLETTER_EDITION_22_CANONICAL_UNSUBSCRIBE_URL);const out=renderEdition22Sendable(variant,tokenUrl);
  assert.equal(out.html,canonical.html.replaceAll(NEWSLETTER_EDITION_22_CANONICAL_UNSUBSCRIBE_URL,tokenUrl));assert.equal(out.text,canonical.text.replaceAll(NEWSLETTER_EDITION_22_CANONICAL_UNSUBSCRIBE_URL,tokenUrl));
  for(const body of [out.html,out.text]){assert.equal(body.split(tokenUrl).length,2);assert.doesNotMatch(body,/BORRADOR PARA REVISIÓN|PREVIEW LOCAL|data:image|edition22-preview-token-fixture|src="assets\//);}
  const names=["eventomotor-header.png","01-cabalgata.webp",...(variant==="national"?["02-ubeda.webp","03-cartagena.webp"]:["04-pozuelo.webp","05-jarama.webp"]),"06-leyenda.webp"];
  assert.deepEqual([...out.html.matchAll(/<img src="([^"]+)"/g)].map(m=>m[1]),names.map(n=>"https://www.eventomotor.com/newsletter/2027-01-01/assets/"+n));
  const links=[...out.html.matchAll(/href="([^"]+)"/g)].map(m=>new URL(m[1].replaceAll("&amp;","&")));
  for(const u of links){assert.equal(u.protocol,"https:");if(u.origin!=="https://www.eventomotor.com")assert.ok(external.has(u.href));if(u.searchParams.has("utm_campaign")){assert.equal(u.origin,"https://www.eventomotor.com");assert.equal(u.searchParams.get("utm_campaign"),NEWSLETTER_EDITION_22_CAMPAIGN_KEY);assert.equal(u.searchParams.get("utm_source"),"la_agenda_motor");assert.equal(u.searchParams.get("utm_medium"),"email");assert.ok(u.searchParams.get("utm_content"));tracked.add(u.href);}}
  assert.equal(links.length,12);
 }
 assert.equal(tracked.size,3);
});

test("six original WebPs plus the two brand assets match exact bytes, dimensions and header opacity", async () => {
  const manifest: Edition22Asset[] = JSON.parse(await readFile(`${EDITION_22_DOCUMENT_ROOT}/asset-manifest.json`,"utf8"));
  assert.equal(manifest.length,8);
  assert.deepEqual(manifest.map(({file,width,height})=>({file,width,height})), EDITION_22_IMAGE_PLAN);
  assert.equal(new Set(manifest.map(asset => asset.sha256)).size,8);
  const expectedFiles = EDITION_22_IMAGE_PLAN.map(({file})=>file).sort();
  for (const dir of [`${EDITION_22_DOCUMENT_ROOT}/assets`,EDITION_22_PUBLIC_ROOT]) {
    assert.deepEqual((await readdir(dir)).sort(),expectedFiles);
  }
  for (const asset of manifest) {
    const bytes=await readFile(`${EDITION_22_DOCUMENT_ROOT}/assets/${asset.file}`);
    assert.deepEqual(bytes,await readFile(`${EDITION_22_PUBLIC_ROOT}/${asset.file}`));
    assert.equal(sha256Edition22(bytes),asset.sha256);
    assert.equal(bytes.length,asset.bytes);
    assert.ok(asset.bytes>0 && asset.bytes<=300_000);
    const [dimension,stats]=await Promise.all([sharp(bytes).metadata(),sharp(bytes).stats()]);
    assert.deepEqual([dimension.width,dimension.height,dimension.format],[asset.width,asset.height,asset.file.endsWith(".webp") ? "webp" : "png"]);
    if (asset.file==="eventomotor-header.png") assert.ok(stats.channels.length<4 || stats.channels[3].min===255);
    if (asset.file==="eventomotor-logo.png") assert.equal(asset.sha256,EDITION_22_OFFICIAL_LOGO_SHA256);
  }
});

test("both previews and canonical hashes reproduce; digest binds each variant, header, protocol", async () => {
  const manifest: Edition22Asset[] = JSON.parse(await readFile(`${EDITION_22_DOCUMENT_ROOT}/asset-manifest.json`,"utf8"));
  const candidate = JSON.parse(await readFile(`${EDITION_22_DOCUMENT_ROOT}/operational-identity-candidate.json`,"utf8"));
  const renders = calculateEdition22Renders();
  assert.equal(candidate.status,"NOT_APPROVED_FOR_PRODUCTION");
  assert.equal(candidate.workflowProtocol,NEWSLETTER_EDITION_22_WORKFLOW_PROTOCOL);
  assert.deepEqual(candidate.renders,renders);
  assert.deepEqual(candidate.identity,calculateEdition22Identity(manifest,renders));
  assert.notEqual(calculateEdition22Identity([{...manifest[0],bytes:manifest[0].bytes+1}],renders).contentManifestDigest,candidate.identity.contentManifestDigest);
  assert.notEqual(calculateEdition22Identity(manifest,{...renders,madrid:{...renders.madrid,html:sha256Edition22("modified")}}).contentManifestDigest,candidate.identity.contentManifestDigest);
  for (const variant of ["national","madrid"] as const) {
    const draft = renderEdition22Draft(variant);
    assert.equal(await readFile(`${EDITION_22_DOCUMENT_ROOT}/preview-${variant}-draft.html`,"utf8"),draft.html);
    assert.equal(await readFile(`${EDITION_22_DOCUMENT_ROOT}/preview-${variant}-draft.txt`,"utf8"),draft.text);
  }
});

test("V3.1 SQL candidate is reproducible and starts with an unconditional abort, never executed", async () => {
  const candidate = JSON.parse(await readFile(`${EDITION_22_DOCUMENT_ROOT}/operational-identity-candidate.json`,"utf8"));
  const sql = await readFile(`${EDITION_22_DOCUMENT_ROOT}/edition-22-rpc-candidate.sql.template`,"utf8");
  const {renderV3Sql} = await import("../../scripts/newsletter-operator/render-v3-sql.mjs");
  const generated = await renderV3Sql(candidate);
  const guard = "do $$ begin raise exception 'ED22_CANDIDATE_ONLY_DO_NOT_INSTALL'; end; $$;";
  assert.match(sql,/begin;\s+do \$\$ begin raise exception 'ED22_CANDIDATE_ONLY_DO_NOT_INSTALL'; end; \$\$;/);
  assert.equal(sql.replace("\n\n"+guard,""),generated);
  assert.ok(sql.includes(candidate.identity.contentManifestDigest));
  for (const op of ["preview","prepare","audit","start_send"]) assert.ok(sql.includes(`public.${op}_newsletter_campaign_edition_22`));
  assert.match(sql,/claim_newsletter_campaign_delivery_edition_22/);
  assert.match(sql,/audience_digest/);
  assert.match(sql,/gmail_approved_at/);
  assert.doesNotMatch(sql,/edition_20|agenda_motor_2026_12_17|@@/);
});

test("inactive seal blocks campaign and protected Gmail before any provider call", async () => {
  const source = {assetManifest:"[]",assets:{}};
  assert.throws(newsletterEdition22CampaignIdentity,/edition_22_not_sealed/);
  assert.throws(()=>validateEdition22SourceIntegrity(source),/edition_22_not_sealed/);
  let calls=0;
  const options = {
    request:{send:true,to:NEWSLETTER_EDITION_22_TEST_RECIPIENT,confirmTo:NEWSLETTER_EDITION_22_TEST_RECIPIENT,confirmPhrase:NEWSLETTER_EDITION_22_TEST_CONFIRM_PHRASE,variant:"madrid"},
    source,
    sender:"La Agenda Motor · EventoMotor <agenda@news.eventomotor.com>",
    replyTo:"info@eventomotor.com",
    environment:{armed:NEWSLETTER_EDITION_22_TEST_ARMED_VALUE,mailTransport:"resend",newsletterMode:"test",recipientAllowlist:NEWSLETTER_EDITION_22_TEST_RECIPIENT},
    clientFactory:()=>{calls++;throw new Error("forbidden mock");}
  };
  await assert.rejects(executeNewsletterEdition22TestSend(options),/edition_22_not_sealed/);
  await assert.rejects(executeNewsletterEdition22TestSend({...options,request:{...options.request,variant:"national"}}),/variant_not_allowed/);
  await assert.rejects(executeNewsletterEdition22TestSend({...options,request:{...options.request,confirmPhrase:"SEND-EDITION-20-TEST"}}),/confirmation_phrase_invalid/);
  await assert.rejects(executeNewsletterEdition22TestSend({...options,environment:{...options.environment,ci:"true"}}),/ci_blocked/);
  assert.equal(calls,0);
});
