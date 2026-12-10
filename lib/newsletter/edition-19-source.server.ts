import "server-only";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { EDITION_19_DOCUMENT_ROOT, requireEdition19Seal, type NewsletterEdition19Source } from "./edition-19-content";

export async function loadNewsletterEdition19Source(root = process.cwd()): Promise<NewsletterEdition19Source> {
  const { assets } = requireEdition19Seal();
  const folder = resolve(root, EDITION_19_DOCUMENT_ROOT);
  const [assetManifest, entries] = await Promise.all([
    readFile(resolve(folder, "asset-manifest.json"), "utf8"),
    Promise.all(assets.map(async ({ file }) => [file, await readFile(resolve(folder, "assets", file))] as const)),
  ]);
  return { assetManifest, assets: Object.fromEntries(entries) };
}
