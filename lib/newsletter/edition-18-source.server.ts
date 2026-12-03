import "server-only";

import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

import {
  assertEdition18SealReady,
  NEWSLETTER_EDITION_18_ASSET_MANIFEST,
  type NewsletterEdition18Source,
} from "@/lib/newsletter/edition-18-content";

const DIRECTORY = "docs/newsletter/ediciones/2026-12-03";

export async function loadNewsletterEdition18Source(
  projectRoot = process.cwd(),
): Promise<NewsletterEdition18Source> {
  assertEdition18SealReady();
  const [assetManifest, entries] = await Promise.all([
    readFile(resolve(projectRoot, DIRECTORY, "asset-manifest.json"), "utf8"),
    Promise.all(NEWSLETTER_EDITION_18_ASSET_MANIFEST.map(async ({ file }) => [
      file,
      await readFile(resolve(projectRoot, DIRECTORY, "assets", file)),
    ] as const)),
  ]);
  return { assetManifest, assets: Object.fromEntries(entries) };
}
