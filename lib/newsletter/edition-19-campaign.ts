import { NEWSLETTER_CAPACITY_V3 } from "./capacity-policy.mjs";
import { calculateEdition19Identity, requireEdition19Seal } from "./edition-19-content";

export const NEWSLETTER_EDITION_19_CAPACITY_POLICY = NEWSLETTER_CAPACITY_V3;
export const NEWSLETTER_EDITION_19_CAMPAIGN_CONFIRM_PHRASE = "SEND-AGENDA-MOTOR-2026-12-10";
export const NEWSLETTER_EDITION_19_CAMPAIGN_ARMED_VALUE = "agenda-motor-2026-12-10-manual-send";

// V3 owns all mutation and audit paths; this module exposes only sealed identity.
export function newsletterEdition19CampaignIdentity() {
  const seal = requireEdition19Seal();
  const identity = calculateEdition19Identity(seal.assets);
  if (identity.contentManifestDigest !== seal.contentManifestDigest) throw new Error("edition_19_campaign_identity_mismatch");
  return identity;
}
