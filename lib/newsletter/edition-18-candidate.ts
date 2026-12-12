// Local candidate calculation only. Never imported by campaign/server runners.
import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { resolve } from "node:path";

import { NEWSLETTER_EDITION_18_ASSET_MANIFEST, canonicalizeEdition18Text } from "./edition-18-content";
import { NEWSLETTER_EDITION_18_CAMPAIGN_KEY, NEWSLETTER_EDITION_18_SUBJECT, NEWSLETTER_EDITION_18_PREHEADER } from "./edition-18-editorial";
import { NEWSLETTER_EDITION_18_CANONICAL_UNSUBSCRIBE_URL, renderEdition18Sendable } from "./edition-18-render";

export const NEWSLETTER_EDITION_18_CANDIDATE_DIRECTORY = "docs/newsletter/ediciones/2026-12-03";
export const edition18CandidateSha256 = (value: string | Uint8Array): string => createHash("sha256").update(value).digest("hex");

export async function calculateNewsletterEdition18Candidate(projectRoot = process.cwd()) {
  const root = resolve(projectRoot, NEWSLETTER_EDITION_18_CANDIDATE_DIRECTORY);
  const assets = JSON.parse(await readFile(resolve(root, "asset-manifest.json"), "utf8")) as typeof NEWSLETTER_EDITION_18_ASSET_MANIFEST;
  if (JSON.stringify(assets) !== JSON.stringify(NEWSLETTER_EDITION_18_ASSET_MANIFEST)) throw new Error("candidate_asset_manifest_mismatch");
  const expected = assets.map(({ file }) => file).sort();
  for (const directory of [resolve(root, "assets"), resolve(projectRoot, "public/newsletter/2026-12-03/assets")]) {
    if (JSON.stringify((await readdir(directory)).sort()) !== JSON.stringify(expected)) throw new Error("candidate_asset_set_mismatch");
    for (const entry of assets) {
      const bytes = await readFile(resolve(directory, entry.file));
      if (bytes.length !== entry.bytes || edition18CandidateSha256(bytes) !== entry.sha256) throw new Error("candidate_asset_digest_mismatch");
    }
  }
  const outputs = {
    national: renderEdition18Sendable("national", NEWSLETTER_EDITION_18_CANONICAL_UNSUBSCRIBE_URL),
    madrid: renderEdition18Sendable("madrid", NEWSLETTER_EDITION_18_CANONICAL_UNSUBSCRIBE_URL),
  };
  const hashes = (render: { html: string; text: string }) => ({
    html: edition18CandidateSha256(canonicalizeEdition18Text(render.html)),
    text: edition18CandidateSha256(canonicalizeEdition18Text(render.text)),
  });
  const renders = { national: hashes(outputs.national), madrid: hashes(outputs.madrid) };
  // Exact production field order and JSON.stringify UTF-8 serialization used by Ed17.
  // No call to the gated operational digest: the unsealed constants stay untouched.
  const manifest = {
    editionKey: NEWSLETTER_EDITION_18_CAMPAIGN_KEY,
    subject: NEWSLETTER_EDITION_18_SUBJECT,
    preheader: NEWSLETTER_EDITION_18_PREHEADER,
    variantMap: {
      national: null,
      "comunidad-de-madrid": "madrid",
      cataluna: null,
      aragon: null,
      galicia: null,
      "sin-region": null,
      unknown: null,
    },
    assets,
    renders,
  };
  return {
    status: "CANDIDATE_ONLY_SEAL_NOT_ACTIVATED" as const,
    manifest,
    contentManifestDigest: edition18CandidateSha256(JSON.stringify(manifest)),
    assetManifestDigest: edition18CandidateSha256(JSON.stringify(assets)),
    outputs,
  };
}
