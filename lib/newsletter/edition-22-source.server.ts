import "server-only";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { EDITION_22_DOCUMENT_ROOT, requireEdition22Seal, type NewsletterEdition22Source } from "./edition-22-content";

export async function loadNewsletterEdition22Source(root = process.cwd()): Promise<NewsletterEdition22Source> {
  const { assets } = requireEdition22Seal();
  const folder = resolve(root, EDITION_22_DOCUMENT_ROOT);
  const [assetManifest, entries] = await Promise.all([
    readFile(resolve(folder, "asset-manifest.json"), "utf8"),
    Promise.all(assets.map(async ({ file }) => [file, await readFile(resolve(folder, "assets", file))] as const)),
  ]);
  return { assetManifest, assets: Object.fromEntries(entries) };
}
