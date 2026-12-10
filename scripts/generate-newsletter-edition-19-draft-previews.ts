import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import sharp from "sharp";
import { NEWSLETTER_CAPACITY_V3 } from "../lib/newsletter/capacity-policy.mjs";
import { EDITION_19_DOCUMENT_ROOT, EDITION_19_IMAGE_PLAN, EDITION_19_OFFICIAL_LOGO_SHA256, calculateEdition19Identity, calculateEdition19Renders, sha256Edition19, type Edition19Asset } from "../lib/newsletter/edition-19-content";
import { renderEdition19Draft } from "../lib/newsletter/edition-19-render";

const root = resolve(EDITION_19_DOCUMENT_ROOT);
const assets = resolve(root, "assets");
const previous = resolve("docs/newsletter/ediciones/2026-12-03/assets");

async function brand(): Promise<void> {
  const [reference, logo] = await Promise.all([
    readFile(resolve(previous, "eventomotor-header.png")),
    readFile(resolve(previous, "eventomotor-logo.png")),
  ]);
  if (sha256Edition19(reference) !== "72420e7782368d46f3cd6818d289f20c479c785a7924ec4fc2e09ed4eb59a7d9" ||
      sha256Edition19(logo) !== EDITION_19_OFFICIAL_LOGO_SHA256) throw new Error("Ed18 brand reference differs");
  const width = 1240;
  const height = 200;
  const background = { r: 5, g: 6, b: 8, alpha: 1 };
  const caption = Buffer.from(`<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg"><text x="620" y="159" text-anchor="middle" fill="#cbd0d8" font-family="Arial, Helvetica, sans-serif" font-size="22" font-weight="700" letter-spacing="3">LA AGENDA MOTOR · EDICIÓN 19 · 11–13 DICIEMBRE 2026</text></svg>`);
  const header = await sharp({ create: { width, height, channels: 4, background } })
    .composite([{ input: logo, left: 360, top: 38 }, { input: caption }])
    .flatten({ background }).png({ compressionLevel: 9, adaptiveFiltering: true }).toBuffer();
  const channels = (await sharp(header).stats()).channels;
  if (header.length > 300_000 || (channels.length > 3 && channels[3].min !== 255)) {
    throw new Error("Ed19 header is too large or not opaque");
  }
  await Promise.all([writeFile(resolve(assets, "eventomotor-logo.png"), logo), writeFile(resolve(assets, "eventomotor-header.png"), header)]);
}

async function main(): Promise<void> {
  if (process.argv.length !== 2) throw new Error("This generator only writes local Ed19 review artifacts");
  await mkdir(assets, { recursive: true });
  await brand();
  const available = new Set(await readdir(assets));
  const planned = new Set<string>(EDITION_19_IMAGE_PLAN.map(({ file }) => file));
  if ([...available].some((file) => !planned.has(file))) throw new Error("Unexpected file in Ed19 assets");
  const missing = EDITION_19_IMAGE_PLAN.filter(({ file }) => !available.has(file)).map(({ file }) => file);
  const renders = calculateEdition19Renders();
  for (const variant of ["national", "madrid"] as const) {
    const preview = renderEdition19Draft(variant, "review-local", available);
    await Promise.all([
      writeFile(resolve(root, `preview-${variant}-draft.html`), preview.html, "utf8"),
      writeFile(resolve(root, `preview-${variant}-draft.txt`), preview.text, "utf8"),
    ]);
  }
  await writeFile(resolve(root, "render-hashes-candidate.json"), JSON.stringify({
    status: missing.length ? "ASSETS_PENDING_SEAL_CLOSED" : "CANDIDATE_ONLY_SEAL_CLOSED",
    missing, renders,
  }, null, 2) + "\n");
  if (missing.length) {
    console.log(JSON.stringify({ previews: "draft", missing, seal: "inactive", rpcCandidate: "waiting_for_asset_bytes" }));
    return;
  }

  const manifest: Edition19Asset[] = await Promise.all(EDITION_19_IMAGE_PLAN.map(async (file) => {
    const bytes = await readFile(resolve(assets, file.file));
    const info = await sharp(bytes).metadata();
    if (info.width !== file.width || info.height !== file.height || info.format !== (file.file.endsWith(".webp") ? "webp" : "png") ||
        !bytes.length || bytes.length > 300_000 || (info.pages ?? 1) !== 1) throw new Error(`Invalid asset: ${file.file}`);
    return { ...file, bytes: bytes.length, sha256: sha256Edition19(bytes) };
  }));
  if (new Set(manifest.map(({ sha256 }) => sha256)).size !== manifest.length) throw new Error("Duplicate image bytes");
  const identity = calculateEdition19Identity(manifest, renders);
  const descriptor = { edition: 19, identity, capacityPolicy: NEWSLETTER_CAPACITY_V3 };
  const { renderV3Sql } = await import("./newsletter-operator/render-v3-sql.mjs");
  const sqlBody = await renderV3Sql(descriptor);
  if (!/^--[^\n]*\n(?:--[^\n]*\n)*\s*begin;/i.test(sqlBody)) throw new Error("Missing V3 transaction boundary");
  const sql = sqlBody.replace("begin;", () => "begin;\n\ndo $$ begin raise exception 'ED19_CANDIDATE_ONLY_DO_NOT_INSTALL'; end; $$;");
  await Promise.all([
    writeFile(resolve(root, "asset-manifest.json"), JSON.stringify(manifest, null, 2) + "\n"),
    writeFile(resolve(root, "operational-identity-candidate.json"), JSON.stringify({ ...descriptor, renders, status: "NOT_APPROVED_FOR_PRODUCTION" }, null, 2) + "\n"),
    writeFile(resolve(root, "edition-19-rpc-candidate.sql.template"), sql),
  ]);
  console.log(JSON.stringify({ previews: "with_all_assets", assetCount: manifest.length, seal: "inactive", rpcCandidate: "non_executable", contentManifestDigest: identity.contentManifestDigest }));
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Ed19 draft generation failed safely");
  process.exitCode = 1;
});
