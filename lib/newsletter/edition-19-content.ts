import { createHash } from "node:crypto";
import { NEWSLETTER_CAPACITY_V3 } from "./capacity-policy.mjs";
import { NEWSLETTER_EDITION_19_CAMPAIGN_KEY, NEWSLETTER_EDITION_19_PLANNED_IMAGES, NEWSLETTER_EDITION_19_PREHEADER, NEWSLETTER_EDITION_19_SUBJECT } from "./edition-19-editorial";
import { NEWSLETTER_EDITION_19_CANONICAL_UNSUBSCRIBE_URL, renderEdition19Sendable } from "./edition-19-render";
import type { NewsletterEdition19ContentVariant } from "./edition-19-territorial";
import { isValidNewsletterActionTokenShape } from "./schemas";

export const NEWSLETTER_EDITION_19_SENDER = "La Agenda Motor · EventoMotor <agenda@news.eventomotor.com>";
export const NEWSLETTER_EDITION_19_REPLY_TO = "info@eventomotor.com";
export const EDITION_19_DOCUMENT_ROOT = "docs/newsletter/ediciones/2026-12-10";
export const EDITION_19_PUBLIC_ROOT = "public/newsletter/2026-12-10/assets";
export const EDITION_19_BRAND_IMAGES = [
  { file: "eventomotor-header.png", width: 1240, height: 200 },
  { file: "eventomotor-logo.png", width: 520, height: 56 },
] as const;
export const EDITION_19_IMAGE_PLAN = [...NEWSLETTER_EDITION_19_PLANNED_IMAGES, ...EDITION_19_BRAND_IMAGES];
export const EDITION_19_OFFICIAL_LOGO_SHA256 = "d68c8763f1651d942736399bd19d81390b54a7df9e3460a4841c48b752d8ccbc";

export type Edition19Asset = { file: string; width: number; height: number; bytes: number; sha256: string };
export type Edition19Hashes = Record<NewsletterEdition19ContentVariant, { html: string; text: string }>;
export type Edition19Seal = {
  assets: readonly Edition19Asset[];
  renders: Edition19Hashes;
  contentManifestDigest: string;
};
export type NewsletterEdition19Source = {
  assetManifest: string;
  assets: Readonly<Record<string, Uint8Array>>;
};

// Candidate generation cannot change this gate. Set only after separate authorization
// and after the eight public asset URLs have passed byte-for-byte verification.
function approvedSeal(): Edition19Seal | null { return null; }
const approved = approvedSeal();
export const NEWSLETTER_EDITION_19_ASSET_MANIFEST = approved?.assets ?? [];
export const sha256Edition19 = (value: string | Uint8Array): string => createHash("sha256").update(value).digest("hex");
const canon = (value: string) => value.replace(/\r\n?/g, "\n");
const sha = (value: string) => /^[0-9a-f]{64}$/.test(value) && value !== "0".repeat(64);

export function calculateEdition19Renders(): Edition19Hashes {
  function hashes(variant: NewsletterEdition19ContentVariant) {
    const render = renderEdition19Sendable(variant, NEWSLETTER_EDITION_19_CANONICAL_UNSUBSCRIBE_URL);
    return { html: sha256Edition19(canon(render.html)), text: sha256Edition19(canon(render.text)) };
  }
  return { national: hashes("national"), madrid: hashes("madrid") };
}

export function calculateEdition19Identity(assets: readonly Edition19Asset[], renders = calculateEdition19Renders()) {
  const manifest = {
    editionKey: NEWSLETTER_EDITION_19_CAMPAIGN_KEY,
    subject: NEWSLETTER_EDITION_19_SUBJECT,
    preheader: NEWSLETTER_EDITION_19_PREHEADER,
    capacityPolicy: NEWSLETTER_CAPACITY_V3,
    variantMap: { default: "national", "comunidad-de-madrid": "madrid" },
    assets,
    renders,
  };
  return {
    editionKey: manifest.editionKey,
    subject: manifest.subject,
    htmlSha256: renders.national.html,
    textSha256: renders.national.text,
    contentManifestDigest: sha256Edition19(JSON.stringify(manifest)),
  };
}

export function requireEdition19Seal(): Edition19Seal {
  if (!approved || approved.assets.length !== EDITION_19_IMAGE_PLAN.length ||
      !sha(approved.contentManifestDigest) ||
      ![approved.renders.national.html, approved.renders.national.text, approved.renders.madrid.html, approved.renders.madrid.text].every(sha)) {
    throw new Error("edition_19_not_sealed");
  }
  return approved;
}

export function validateEdition19SourceIntegrity(source: NewsletterEdition19Source): void {
  const seal = requireEdition19Seal();
  if (JSON.stringify(JSON.parse(source.assetManifest)) !== JSON.stringify(seal.assets) ||
      Object.keys(source.assets).length !== seal.assets.length) throw new Error("edition_19_asset_manifest_mismatch");
  for (const [i, expected] of EDITION_19_IMAGE_PLAN.entries()) {
    const row = seal.assets[i];
    const bytes = source.assets[expected.file];
    if (!row || row.file !== expected.file || row.width !== expected.width || row.height !== expected.height ||
        !sha(row.sha256) || !bytes?.length || bytes.length > 300_000 ||
        row.bytes !== bytes.length || row.sha256 !== sha256Edition19(bytes)) throw new Error("edition_19_asset_mismatch");
  }
  const renders = calculateEdition19Renders();
  if (JSON.stringify(renders) !== JSON.stringify(seal.renders) ||
      calculateEdition19Identity(seal.assets, renders).contentManifestDigest !== seal.contentManifestDigest) {
    throw new Error("edition_19_render_seal_mismatch");
  }
}

export function prepareEdition19Content(source: NewsletterEdition19Source, variant: NewsletterEdition19ContentVariant, unsubscribeUrl: string) {
  validateEdition19SourceIntegrity(source);
  const url = new URL(unsubscribeUrl);
  if (url.origin !== "https://www.eventomotor.com" || url.pathname !== "/newsletter/unsubscribe" ||
      url.username || url.password || url.hash || [...url.searchParams].length !== 1 ||
      !isValidNewsletterActionTokenShape(url.searchParams.get("token") ?? "") ||
      url.toString() === NEWSLETTER_EDITION_19_CANONICAL_UNSUBSCRIBE_URL) throw new Error("edition_19_unsubscribe_invalid");
  return { ...renderEdition19Sendable(variant, url.toString()), variant };
}
