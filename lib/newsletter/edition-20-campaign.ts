import { NEWSLETTER_CAPACITY_V3 } from "./capacity-policy.mjs";
import { calculateEdition20Identity, requireEdition20Seal } from "./edition-20-content";

export const NEWSLETTER_EDITION_20_CAPACITY_POLICY = NEWSLETTER_CAPACITY_V3;
export const NEWSLETTER_EDITION_20_WORKFLOW_PROTOCOL = "newsletter-v3.1" as const;
export const NEWSLETTER_EDITION_20_CAMPAIGN_CONFIRM_PHRASE = "SEND-AGENDA-MOTOR-2026-12-17";
export const NEWSLETTER_EDITION_20_CAMPAIGN_ARMED_VALUE = "agenda-motor-2026-12-17-manual-send";

// V3 owns all mutation and audit paths; this module exposes only sealed identity.
export function newsletterEdition20CampaignIdentity() {
  const seal = requireEdition20Seal();
  const identity = calculateEdition20Identity(seal.assets);
  if (identity.contentManifestDigest !== seal.contentManifestDigest) throw new Error("edition_20_campaign_identity_mismatch");
  return identity;
}

