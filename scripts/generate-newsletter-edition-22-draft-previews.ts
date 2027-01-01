import { readFile, readdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import sharp from "sharp";
import { NEWSLETTER_EDITION_22_CAPACITY_POLICY, NEWSLETTER_EDITION_22_WORKFLOW_PROTOCOL } from "../lib/newsletter/edition-22-campaign";
import { EDITION_22_DOCUMENT_ROOT, EDITION_22_IMAGE_PLAN, EDITION_22_OFFICIAL_LOGO_SHA256, EDITION_22_PUBLIC_ROOT, calculateEdition22Identity, calculateEdition22Renders, sha256Edition22, type Edition22Asset } from "../lib/newsletter/edition-22-content";
import { renderEdition22Draft } from "../lib/newsletter/edition-22-render";

async function main() {
  if (process.argv.length !== 2) throw new Error("Ed22 generator accepts no operational arguments");
  const root = resolve(EDITION_22_DOCUMENT_ROOT);
  const review = resolve(root, "assets");
  const planned = EDITION_22_IMAGE_PLAN.map(({ file }) => file).sort();
  for (const dir of [review, EDITION_22_PUBLIC_ROOT]) {
    if (JSON.stringify((await readdir(dir)).sort()) !== JSON.stringify(planned)) throw new Error("Ed22 unexpected/missing asset");
  }
  const manifest: Edition22Asset[] = await Promise.all(EDITION_22_IMAGE_PLAN.map(async (asset) => {
    const bytes = await readFile(resolve(review, asset.file));
    const published = await readFile(resolve(EDITION_22_PUBLIC_ROOT, asset.file));
    const [info, stats] = await Promise.all([sharp(bytes).metadata(), sharp(bytes).stats()]);
    if (!bytes.equals(published) || info.width !== asset.width || info.height !== asset.height ||
        info.format !== (asset.file.endsWith(".webp") ? "webp" : "png") || (info.pages ?? 1) !== 1 || !bytes.length || bytes.length > 300_000 ||
        (asset.file === "eventomotor-header.png" && stats.channels.length === 4 && stats.channels[3].min !== 255) ||
        (asset.file === "eventomotor-logo.png" && sha256Edition22(bytes) !== EDITION_22_OFFICIAL_LOGO_SHA256)) throw new Error("Ed22 asset integrity failed: " + asset.file);
    return {...asset, bytes: bytes.length, sha256: sha256Edition22(bytes)};
  }));
  if (new Set(manifest.map(({sha256}) => sha256)).size !== manifest.length) throw new Error("Duplicate asset bytes");
  const renders = calculateEdition22Renders();
  const identity = calculateEdition22Identity(manifest, renders);
  const descriptor = {edition: 22, identity, capacityPolicy: NEWSLETTER_EDITION_22_CAPACITY_POLICY, workflowProtocol: NEWSLETTER_EDITION_22_WORKFLOW_PROTOCOL};
  const {renderV3Sql} = await import("./newsletter-operator/render-v3-sql.mjs");
  const sqlBody = await renderV3Sql(descriptor);
  if (!/^--[^\n]*\n(?:--[^\n]*\n)*\s*begin;/i.test(sqlBody)) throw new Error("Missing V3 transaction boundary");
  const sql = sqlBody.replace("begin;", () => "begin;\n\ndo $$ begin raise exception 'ED22_CANDIDATE_ONLY_DO_NOT_INSTALL'; end; $$;");
  for (const variant of ["national", "madrid"] as const) {
    const out = renderEdition22Draft(variant);
    await writeFile(resolve(root, `preview-${variant}-draft.html`), out.html, "utf8");
    await writeFile(resolve(root, `preview-${variant}-draft.txt`), out.text, "utf8");
  }
  await Promise.all([
    writeFile(resolve(root, "asset-manifest.json"), JSON.stringify(manifest, null, 2) + "\n"),
    writeFile(resolve(root, "render-hashes-candidate.json"), JSON.stringify({status:"CANDIDATE_ONLY_SEAL_CLOSED", missing:[], renders}, null, 2) + "\n"),
    writeFile(resolve(root, "operational-identity-candidate.json"), JSON.stringify({...descriptor, renders, status:"NOT_APPROVED_FOR_PRODUCTION"}, null, 2) + "\n"),
    writeFile(resolve(root, "edition-22-rpc-candidate.sql.template"), sql),
  ]);
  console.log(JSON.stringify({previews:"draft", assetCount:manifest.length, seal:"inactive", rpcCandidate:"non_executable", contentManifestDigest:identity.contentManifestDigest}));
}
void main().catch((error: unknown) => { console.error(error instanceof Error ? error.message : "Ed22 draft failed safely"); process.exitCode = 1; });
