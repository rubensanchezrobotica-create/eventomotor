import { createHash } from "node:crypto";
import { NEWSLETTER_CAPACITY_V3 } from "./capacity-policy.mjs";
import { NEWSLETTER_EDITION_22_CAMPAIGN_KEY, NEWSLETTER_EDITION_22_PLANNED_IMAGES, NEWSLETTER_EDITION_22_PREHEADER, NEWSLETTER_EDITION_22_SUBJECT } from "./edition-22-editorial";
import { NEWSLETTER_EDITION_22_CANONICAL_UNSUBSCRIBE_URL, renderEdition22Sendable } from "./edition-22-render";
import type { NewsletterEdition22ContentVariant } from "./edition-22-territorial";
import { isValidNewsletterActionTokenShape } from "./schemas";

export const NEWSLETTER_EDITION_22_SENDER = "La Agenda Motor · EventoMotor <agenda@news.eventomotor.com>";
export const NEWSLETTER_EDITION_22_REPLY_TO = "info@eventomotor.com";
export const EDITION_22_DOCUMENT_ROOT = "docs/newsletter/ediciones/2027-01-01";
export const EDITION_22_PUBLIC_ROOT = "public/newsletter/2027-01-01/assets";
export const EDITION_22_BRAND_IMAGES = [
  { file: "eventomotor-header.png", width: 1240, height: 200 },
  { file: "eventomotor-logo.png", width: 520, height: 56 },
] as const;
export const EDITION_22_IMAGE_PLAN = [...NEWSLETTER_EDITION_22_PLANNED_IMAGES, ...EDITION_22_BRAND_IMAGES];

export const EDITION_22_OFFICIAL_LOGO_SHA256 = "d68c8763f1651d942736399bd19d81390b54a7df9e3460a4841c48b752d8ccbc";

export type Edition22Asset = { file: string; width: number; height: number; bytes: number; sha256: string };
export type Edition22Hashes = Record<NewsletterEdition22ContentVariant, { html: string; text: string }>;
export type Edition22Seal = {
  assets: readonly Edition22Asset[];
  renders: Edition22Hashes;
  contentManifestDigest: string;
};
export type NewsletterEdition22Source = {
  assetManifest: string;
  assets: Readonly<Record<string, Uint8Array>>;
};

// Candidate generation cannot change this gate. Set only after separate authorization
// and after all eight public asset URLs have passed byte-for-byte verification.
function approvedSeal(): Edition22Seal | null { return null; }
const approved = approvedSeal();
export const NEWSLETTER_EDITION_22_ASSET_MANIFEST = approved?.assets ?? [];
export const sha256Edition22 = (value: string | Uint8Array): string => createHash("sha256").update(value).digest("hex");
const canon = (value: string) => value.replace(/\r\n?/g, "\n");
const sha = (value: string) => /^[0-9a-f]{64}$/.test(value) && value !== "0".repeat(64);

export function calculateEdition22Renders(): Edition22Hashes {
  function hashes(variant: NewsletterEdition22ContentVariant) {
    const render = renderEdition22Sendable(variant, NEWSLETTER_EDITION_22_CANONICAL_UNSUBSCRIBE_URL);
    return { html: sha256Edition22(canon(render.html)), text: sha256Edition22(canon(render.text)) };
  }
  return { national: hashes("national"), madrid: hashes("madrid") };
}

export function calculateEdition22Identity(assets: readonly Edition22Asset[], renders = calculateEdition22Renders()) {
  const manifest = {
    editionKey: NEWSLETTER_EDITION_22_CAMPAIGN_KEY,
    subject: NEWSLETTER_EDITION_22_SUBJECT,
    preheader: NEWSLETTER_EDITION_22_PREHEADER,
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
    contentManifestDigest: sha256Edition22(JSON.stringify(manifest)),
  };
}

export function requireEdition22Seal(): Edition22Seal {
  if (!approved || approved.assets.length !== EDITION_22_IMAGE_PLAN.length ||
      !sha(approved.contentManifestDigest) ||
      ![approved.renders.national.html, approved.renders.national.text, approved.renders.madrid.html, approved.renders.madrid.text].every(sha)) {
    throw new Error("edition_22_not_sealed");
  }
  return approved;
}

export function validateEdition22SourceIntegrity(source: NewsletterEdition22Source): void {
  const seal = requireEdition22Seal();
  if (JSON.stringify(JSON.parse(source.assetManifest)) !== JSON.stringify(seal.assets) ||
      Object.keys(source.assets).length !== seal.assets.length) throw new Error("edition_22_asset_manifest_mismatch");
  for (const [i, expected] of EDITION_22_IMAGE_PLAN.entries()) {
    const row = seal.assets[i];
    const bytes = source.assets[expected.file];
    if (!row || row.file !== expected.file || row.width !== expected.width || row.height !== expected.height ||
        !sha(row.sha256) || !bytes?.length || bytes.length > 300_000 ||
        row.bytes !== bytes.length || row.sha256 !== sha256Edition22(bytes)) throw new Error("edition_22_asset_mismatch");
  }
  const renders = calculateEdition22Renders();
  if (JSON.stringify(renders) !== JSON.stringify(seal.renders) ||
      calculateEdition22Identity(seal.assets, renders).contentManifestDigest !== seal.contentManifestDigest) {
    throw new Error("edition_22_render_seal_mismatch");
  }
}

export function prepareEdition22Content(source: NewsletterEdition22Source, variant: NewsletterEdition22ContentVariant, unsubscribeUrl: string) {
  validateEdition22SourceIntegrity(source);
  const url = new URL(unsubscribeUrl);
  if (url.origin !== "https://www.eventomotor.com" || url.pathname !== "/newsletter/unsubscribe" ||
      url.username || url.password || url.hash || [...url.searchParams].length !== 1 ||
      !isValidNewsletterActionTokenShape(url.searchParams.get("token") ?? "") ||
      url.toString() === NEWSLETTER_EDITION_22_CANONICAL_UNSUBSCRIBE_URL) throw new Error("edition_22_unsubscribe_invalid");
  return { ...renderEdition22Sendable(variant, url.toString()), variant };
}
