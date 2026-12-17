import { readFile, readdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import sharp from "sharp";
import { NEWSLETTER_EDITION_20_CAPACITY_POLICY, NEWSLETTER_EDITION_20_WORKFLOW_PROTOCOL } from "../lib/newsletter/edition-20-campaign";
import { EDITION_20_DOCUMENT_ROOT, EDITION_20_IMAGE_PLAN, EDITION_20_OFFICIAL_LOGO_SHA256, EDITION_20_PUBLIC_ROOT, calculateEdition20Identity, calculateEdition20Renders, sha256Edition20, type Edition20Asset } from "../lib/newsletter/edition-20-content";
import { renderEdition20Draft } from "../lib/newsletter/edition-20-render";

async function main() {
  if (process.argv.length !== 2) throw new Error("Ed20 generator accepts no operational arguments");
  const root = resolve(EDITION_20_DOCUMENT_ROOT);
  const review = resolve(root, "assets");
  const planned = EDITION_20_IMAGE_PLAN.map(({ file }) => file).sort();
  for (const dir of [review, EDITION_20_PUBLIC_ROOT]) {
    if (JSON.stringify((await readdir(dir)).sort()) !== JSON.stringify(planned)) throw new Error("Ed20 unexpected/missing asset");
  }
  const manifest: Edition20Asset[] = await Promise.all(EDITION_20_IMAGE_PLAN.map(async (asset) => {
    const bytes = await readFile(resolve(review, asset.file));
    const published = await readFile(resolve(EDITION_20_PUBLIC_ROOT, asset.file));
    const [info, stats] = await Promise.all([sharp(bytes).metadata(), sharp(bytes).stats()]);
    if (!bytes.equals(published) || info.width !== asset.width || info.height !== asset.height ||
        info.format !== (asset.file.endsWith(".webp") ? "webp" : "png") || (info.pages ?? 1) !== 1 || !bytes.length || bytes.length > 300_000 ||
        (asset.file === "eventomotor-header.png" && stats.channels.length === 4 && stats.channels[3].min !== 255) ||
        (asset.file === "eventomotor-logo.png" && sha256Edition20(bytes) !== EDITION_20_OFFICIAL_LOGO_SHA256)) throw new Error("Ed20 asset integrity failed: " + asset.file);
    return {...asset, bytes: bytes.length, sha256: sha256Edition20(bytes)};
  }));
  if (new Set(manifest.map(({sha256}) => sha256)).size !== manifest.length) throw new Error("Duplicate asset bytes");
  const renders = calculateEdition20Renders();
  const identity = calculateEdition20Identity(manifest, renders);
  const descriptor = {edition: 20, identity, capacityPolicy: NEWSLETTER_EDITION_20_CAPACITY_POLICY, workflowProtocol: NEWSLETTER_EDITION_20_WORKFLOW_PROTOCOL};
  const {renderV3Sql} = await import("./newsletter-operator/render-v3-sql.mjs");
  const sqlBody = await renderV3Sql(descriptor);
  if (!/^--[^\n]*\n(?:--[^\n]*\n)*\s*begin;/i.test(sqlBody)) throw new Error("Missing V3 transaction boundary");
  const sql = sqlBody.replace("begin;", () => "begin;\n\ndo $$ begin raise exception 'ED20_CANDIDATE_ONLY_DO_NOT_INSTALL'; end; $$;");
  for (const variant of ["national", "madrid"] as const) {
    const out = renderEdition20Draft(variant);
    await writeFile(resolve(root, `preview-${variant}-draft.html`), out.html, "utf8");
    await writeFile(resolve(root, `preview-${variant}-draft.txt`), out.text, "utf8");
  }
  await Promise.all([
    writeFile(resolve(root, "asset-manifest.json"), JSON.stringify(manifest, null, 2) + "\n"),
    writeFile(resolve(root, "render-hashes-candidate.json"), JSON.stringify({status:"CANDIDATE_ONLY_SEAL_CLOSED", missing:[], renders}, null, 2) + "\n"),
    writeFile(resolve(root, "operational-identity-candidate.json"), JSON.stringify({...descriptor, renders, status:"NOT_APPROVED_FOR_PRODUCTION"}, null, 2) + "\n"),
    writeFile(resolve(root, "edition-20-rpc-candidate.sql.template"), sql),
  ]);
  console.log(JSON.stringify({previews:"draft", assetCount:manifest.length, seal:"inactive", rpcCandidate:"non_executable", contentManifestDigest:identity.contentManifestDigest}));
}
void main().catch((error: unknown) => { console.error(error instanceof Error ? error.message : "Ed20 draft failed safely"); process.exitCode = 1; });
