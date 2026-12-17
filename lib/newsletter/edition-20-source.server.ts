import "server-only";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { EDITION_20_DOCUMENT_ROOT, requireEdition20Seal, type NewsletterEdition20Source } from "./edition-20-content";

export async function loadNewsletterEdition20Source(root = process.cwd()): Promise<NewsletterEdition20Source> {
  const { assets } = requireEdition20Seal();
  const folder = resolve(root, EDITION_20_DOCUMENT_ROOT);
  const [assetManifest, entries] = await Promise.all([
    readFile(resolve(folder, "asset-manifest.json"), "utf8"),
    Promise.all(assets.map(async ({ file }) => [file, await readFile(resolve(folder, "assets", file))] as const)),
  ]);
  return { assetManifest, assets: Object.fromEntries(entries) };
}

