import { createHash } from "node:crypto";

import { isValidNewsletterActionTokenShape } from "@/lib/newsletter/schemas";
import {
  NEWSLETTER_EDITION_18_CAMPAIGN_KEY,
  NEWSLETTER_EDITION_18_PREHEADER,
  NEWSLETTER_EDITION_18_SUBJECT,
} from "@/lib/newsletter/edition-18-editorial";
import {
  NEWSLETTER_EDITION_18_CANONICAL_UNSUBSCRIBE_URL,
  renderEdition18Sendable,
} from "@/lib/newsletter/edition-18-render";
import type { NewsletterEdition18ContentVariant } from "@/lib/newsletter/edition-18-territorial";

export const NEWSLETTER_EDITION_18_SENDER =
  "La Agenda Motor · EventoMotor <agenda@news.eventomotor.com>";
export const NEWSLETTER_EDITION_18_REPLY_TO = "info@eventomotor.com";
// Operational seal deliberately inactive. Candidate values live only in candidate artifacts.
const UNSEALED_SHA256 = "0".repeat(64);
export const NEWSLETTER_EDITION_18_RENDER_SHA256 = {
  national: { html: UNSEALED_SHA256, text: UNSEALED_SHA256 },
  madrid: { html: UNSEALED_SHA256, text: UNSEALED_SHA256 },
} as const;
// The national canonical render anchors the five-argument campaign identity;
// the manifest also seals the Madrid render and the exact eight local assets.
export const NEWSLETTER_EDITION_18_HTML_SHA256 = NEWSLETTER_EDITION_18_RENDER_SHA256.national.html;
export const NEWSLETTER_EDITION_18_TEXT_SHA256 = NEWSLETTER_EDITION_18_RENDER_SHA256.national.text;
export const NEWSLETTER_EDITION_18_CONTENT_MANIFEST_SHA256 = UNSEALED_SHA256;

export type NewsletterEdition18AssetManifestEntry = {
  file: string;
  width: number;
  height: number;
  bytes: number;
  sha256: string;
};

export const NEWSLETTER_EDITION_18_ASSET_MANIFEST: readonly NewsletterEdition18AssetManifestEntry[] = [
  {
    "file": "01-enduroc-les-comes-hero.webp",
    "width": 1200,
    "height": 675,
    "bytes": 168004,
    "sha256": "74f2073b4331c802f4fdd9690380bd764af62fc249834c37fb9284008d7d39fb"
  },
  {
    "file": "02-feria-automovil-valencia.webp",
    "width": 800,
    "height": 500,
    "bytes": 119650,
    "sha256": "5a2fff601c089208fcc9e360e47e0b988718e72afe3f25460c70826eb32b5997"
  },
  {
    "file": "03-rallye-guia-isora.webp",
    "width": 800,
    "height": 500,
    "bytes": 93178,
    "sha256": "4c9bb0d6c454fb6f913054f24cdb36cd13f05d273622676e4d7da8858feeed69"
  },
  {
    "file": "04-lecont-trophy-chiva.webp",
    "width": 800,
    "height": 500,
    "bytes": 86142,
    "sha256": "4a9115fd82e8f9788982fe11e997fa54a614172c5c449d6736e9e27497b3572c"
  },
  {
    "file": "05-retromovil-madrid.webp",
    "width": 800,
    "height": 500,
    "bytes": 99212,
    "sha256": "ced40932d919aa27dea03c14ebb64cae3bee77f254daa4c47353fdc0b99c8056"
  },
  {
    "file": "06-madrid-expo-camper.webp",
    "width": 800,
    "height": 500,
    "bytes": 99138,
    "sha256": "ebdf5399bfc3bbeee50812279682c924dc6d4dd9e1df25f39450dddefb5b2829"
  },
  {
    "file": "eventomotor-header.png",
    "width": 1240,
    "height": 200,
    "bytes": 37554,
    "sha256": "72420e7782368d46f3cd6818d289f20c479c785a7924ec4fc2e09ed4eb59a7d9"
  },
  {
    "file": "eventomotor-logo.png",
    "width": 520,
    "height": 56,
    "bytes": 26745,
    "sha256": "d68c8763f1651d942736399bd19d81390b54a7df9e3460a4841c48b752d8ccbc"
  }
];

export type NewsletterEdition18Source = {
  assetManifest: string;
  assets: Readonly<Record<string, Uint8Array>>;
};

export class NewsletterEdition18ContentError extends Error {
  constructor(readonly code: string) {
    super(`Edition 18 content blocked: ${code}.`);
    this.name = "NewsletterEdition18ContentError";
  }
}

function fail(code: string): never {
  throw new NewsletterEdition18ContentError(code);
}

function sha256(value: string | Uint8Array): string {
  return createHash("sha256").update(value).digest("hex");
}

export function canonicalizeEdition18Text(value: string): string {
  return value.replace(/\r\n?/g, "\n");
}

export function newsletterEdition18ContentManifestDigest(): string {
  assertEdition18SealReady();
  return sha256(JSON.stringify({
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
    assets: NEWSLETTER_EDITION_18_ASSET_MANIFEST,
    renders: NEWSLETTER_EDITION_18_RENDER_SHA256,
  }));
}

export function assertEdition18SealReady(): void {
  if (
    NEWSLETTER_EDITION_18_CONTENT_MANIFEST_SHA256 === UNSEALED_SHA256 ||
    NEWSLETTER_EDITION_18_ASSET_MANIFEST.some((entry) => entry.bytes === 0 || entry.sha256 === UNSEALED_SHA256) ||
    Object.values(NEWSLETTER_EDITION_18_RENDER_SHA256).some(
      (render) => render.html === UNSEALED_SHA256 || render.text === UNSEALED_SHA256,
    )
  ) fail("edition_not_sealed");
}

export function validateEdition18SourceIntegrity(source: NewsletterEdition18Source): void {
  assertEdition18SealReady();
  let parsed: unknown;
  try {
    parsed = JSON.parse(source.assetManifest);
  } catch {
    fail("asset_manifest_invalid");
  }
  if (JSON.stringify(parsed) !== JSON.stringify(NEWSLETTER_EDITION_18_ASSET_MANIFEST)) {
    fail("asset_manifest_mismatch");
  }
  const expectedFiles = NEWSLETTER_EDITION_18_ASSET_MANIFEST.map(({ file }) => file).sort();
  const actualFiles = Object.keys(source.assets).sort();
  if (JSON.stringify(actualFiles) !== JSON.stringify(expectedFiles)) fail("asset_set_mismatch");
  for (const entry of NEWSLETTER_EDITION_18_ASSET_MANIFEST) {
    const bytes = source.assets[entry.file];
    if (!bytes || bytes.byteLength !== entry.bytes || entry.bytes > 300_000 || sha256(bytes) !== entry.sha256) {
      fail("asset_digest_mismatch");
    }
  }
  if (newsletterEdition18ContentManifestDigest() !== NEWSLETTER_EDITION_18_CONTENT_MANIFEST_SHA256) {
    fail("content_manifest_digest_mismatch");
  }
  for (const variant of ["national", "madrid"] as const) {
    const rendered = renderEdition18Sendable(variant, NEWSLETTER_EDITION_18_CANONICAL_UNSUBSCRIBE_URL);
    const expected = NEWSLETTER_EDITION_18_RENDER_SHA256[variant];
    if (
      sha256(canonicalizeEdition18Text(rendered.html)) !== expected.html ||
      sha256(canonicalizeEdition18Text(rendered.text)) !== expected.text
    ) fail("render_digest_mismatch");
    if (
      rendered.html.includes("PREVIEW LOCAL") ||
      rendered.html.includes('src="assets/') ||
      rendered.html.includes("{{") ||
      rendered.text.includes("{{")
    ) fail("sendable_render_invalid");
    const images = [...rendered.html.matchAll(/<img\b[^>]*\bsrc="([^"]+)"/g)].map((match) => match[1]);
    if (
      images.length !== (variant === "madrid" ? 7 : 6) ||
      new Set(images).size !== images.length ||
      images.some((url) => !url?.startsWith("https://www.eventomotor.com/newsletter/2026-12-03/assets/"))
    ) fail("sendable_assets_invalid");
  }
}

export function validateEdition18UnsubscribeUrl(value: string): string {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    fail("unsubscribe_url_invalid");
  }
  const entries = [...parsed.searchParams.entries()];
  if (
    parsed.protocol !== "https:" ||
    parsed.origin !== "https://www.eventomotor.com" ||
    parsed.pathname !== "/newsletter/unsubscribe" ||
    parsed.username || parsed.password || parsed.hash ||
    entries.length !== 1 || entries[0]?.[0] !== "token" ||
    !isValidNewsletterActionTokenShape(entries[0]?.[1] ?? "")
  ) fail("unsubscribe_url_invalid");
  return parsed.toString();
}

export function prepareEdition18Content(
  source: NewsletterEdition18Source,
  variant: NewsletterEdition18ContentVariant,
  unsubscribeUrl: string,
): { html: string; text: string; variant: NewsletterEdition18ContentVariant } {
  validateEdition18SourceIntegrity(source);
  if (variant !== "national" && variant !== "madrid") fail("content_variant_invalid");
  const content = renderEdition18Sendable(variant, validateEdition18UnsubscribeUrl(unsubscribeUrl));
  if (content.html.includes(NEWSLETTER_EDITION_18_CANONICAL_UNSUBSCRIBE_URL)) {
    fail("subscriber_unsubscribe_missing");
  }
  return { ...content, variant };
}
