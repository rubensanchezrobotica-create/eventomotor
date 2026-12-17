import { createHash } from "node:crypto";
import { NEWSLETTER_CAPACITY_V3 } from "./capacity-policy.mjs";
import { NEWSLETTER_EDITION_20_CAMPAIGN_KEY, NEWSLETTER_EDITION_20_PLANNED_IMAGES, NEWSLETTER_EDITION_20_PREHEADER, NEWSLETTER_EDITION_20_SUBJECT } from "./edition-20-editorial";
import { NEWSLETTER_EDITION_20_CANONICAL_UNSUBSCRIBE_URL, renderEdition20Sendable } from "./edition-20-render";
import type { NewsletterEdition20ContentVariant } from "./edition-20-territorial";
import { isValidNewsletterActionTokenShape } from "./schemas";

export const NEWSLETTER_EDITION_20_SENDER = "La Agenda Motor · EventoMotor <agenda@news.eventomotor.com>";
export const NEWSLETTER_EDITION_20_REPLY_TO = "info@eventomotor.com";
export const EDITION_20_DOCUMENT_ROOT = "docs/newsletter/ediciones/2026-12-17";
export const EDITION_20_PUBLIC_ROOT = "public/newsletter/2026-12-17/assets";
export const EDITION_20_BRAND_IMAGES = [
  { file: "eventomotor-header.png", width: 1240, height: 200 },
  { file: "eventomotor-logo.png", width: 520, height: 56 },
] as const;
export const EDITION_20_IMAGE_PLAN = [...NEWSLETTER_EDITION_20_PLANNED_IMAGES, ...EDITION_20_BRAND_IMAGES];

export const EDITION_20_OFFICIAL_LOGO_SHA256 = "d68c8763f1651d942736399bd19d81390b54a7df9e3460a4841c48b752d8ccbc";

export type Edition20Asset = { file: string; width: number; height: number; bytes: number; sha256: string };
export type Edition20Hashes = Record<NewsletterEdition20ContentVariant, { html: string; text: string }>;
export type Edition20Seal = {
  assets: readonly Edition20Asset[];
  renders: Edition20Hashes;
  contentManifestDigest: string;
};
export type NewsletterEdition20Source = {
  assetManifest: string;
  assets: Readonly<Record<string, Uint8Array>>;
};

// Candidate generation cannot change this gate. Set only after separate authorization
// and after all eight public asset URLs have passed byte-for-byte verification.
function approvedSeal(): Edition20Seal | null { return null; }
const approved = approvedSeal();
export const NEWSLETTER_EDITION_20_ASSET_MANIFEST = approved?.assets ?? [];
export const sha256Edition20 = (value: string | Uint8Array): string => createHash("sha256").update(value).digest("hex");
const canon = (value: string) => value.replace(/\r\n?/g, "\n");
const sha = (value: string) => /^[0-9a-f]{64}$/.test(value) && value !== "0".repeat(64);

export function calculateEdition20Renders(): Edition20Hashes {
  function hashes(variant: NewsletterEdition20ContentVariant) {
    const render = renderEdition20Sendable(variant, NEWSLETTER_EDITION_20_CANONICAL_UNSUBSCRIBE_URL);
    return { html: sha256Edition20(canon(render.html)), text: sha256Edition20(canon(render.text)) };
  }
  return { national: hashes("national"), madrid: hashes("madrid") };
}

export function calculateEdition20Identity(assets: readonly Edition20Asset[], renders = calculateEdition20Renders()) {
  const manifest = {
    editionKey: NEWSLETTER_EDITION_20_CAMPAIGN_KEY,
    subject: NEWSLETTER_EDITION_20_SUBJECT,
    preheader: NEWSLETTER_EDITION_20_PREHEADER,
    capacityPolicy: NEWSLETTER_CAPACITY_V3,
    workflowProtocol: "newsletter-v3.1",
    variantMap: { default: "national", "comunidad-de-madrid": "madrid" },
    assets,
    renders,
  };
  return {
    editionKey: manifest.editionKey,
    subject: manifest.subject,
    htmlSha256: renders.national.html,
    textSha256: renders.national.text,
    contentManifestDigest: sha256Edition20(JSON.stringify(manifest)),
  };
}

export function requireEdition20Seal(): Edition20Seal {
  if (!approved || approved.assets.length !== EDITION_20_IMAGE_PLAN.length ||
      !sha(approved.contentManifestDigest) ||
      ![approved.renders.national.html, approved.renders.national.text, approved.renders.madrid.html, approved.renders.madrid.text].every(sha)) {
    throw new Error("edition_20_not_sealed");
  }
  return approved;
}

export function validateEdition20SourceIntegrity(source: NewsletterEdition20Source): void {
  const seal = requireEdition20Seal();
  if (JSON.stringify(JSON.parse(source.assetManifest)) !== JSON.stringify(seal.assets) ||
      Object.keys(source.assets).length !== seal.assets.length) throw new Error("edition_20_asset_manifest_mismatch");
  for (const [i, expected] of EDITION_20_IMAGE_PLAN.entries()) {
    const row = seal.assets[i];
    const bytes = source.assets[expected.file];
    if (!row || row.file !== expected.file || row.width !== expected.width || row.height !== expected.height ||
        !sha(row.sha256) || !bytes?.length || bytes.length > 300_000 ||
        row.bytes !== bytes.length || row.sha256 !== sha256Edition20(bytes)) throw new Error("edition_20_asset_mismatch");
  }
  const renders = calculateEdition20Renders();
  if (JSON.stringify(renders) !== JSON.stringify(seal.renders) ||
      calculateEdition20Identity(seal.assets, renders).contentManifestDigest !== seal.contentManifestDigest) {
    throw new Error("edition_20_render_seal_mismatch");
  }
}

export function prepareEdition20Content(source: NewsletterEdition20Source, variant: NewsletterEdition20ContentVariant, unsubscribeUrl: string) {
  validateEdition20SourceIntegrity(source);
  const url = new URL(unsubscribeUrl);
  if (url.origin !== "https://www.eventomotor.com" || url.pathname !== "/newsletter/unsubscribe" ||
      url.username || url.password || url.hash || [...url.searchParams].length !== 1 ||
      !isValidNewsletterActionTokenShape(url.searchParams.get("token") ?? "") ||
      url.toString() === NEWSLETTER_EDITION_20_CANONICAL_UNSUBSCRIBE_URL) throw new Error("edition_20_unsubscribe_invalid");
  return { ...renderEdition20Sendable(variant, url.toString()), variant };
}

