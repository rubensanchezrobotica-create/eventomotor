import { NEWSLETTER_CAPACITY_V3 } from "./capacity-policy.mjs";
import { calculateEdition22Identity, requireEdition22Seal } from "./edition-22-content";

export const NEWSLETTER_EDITION_22_CAPACITY_POLICY = NEWSLETTER_CAPACITY_V3;
export const NEWSLETTER_EDITION_22_WORKFLOW_PROTOCOL = "newsletter-v3.1" as const;
export const NEWSLETTER_EDITION_22_CAMPAIGN_CONFIRM_PHRASE = "SEND-AGENDA-MOTOR-2027-01-01";
export const NEWSLETTER_EDITION_22_CAMPAIGN_ARMED_VALUE = "agenda-motor-2027-01-01-manual-send";

// V3 owns all mutation and audit paths; this module exposes only sealed identity.
export function newsletterEdition22CampaignIdentity() {
  const seal = requireEdition22Seal();
  const identity = calculateEdition22Identity(seal.assets);
  if (identity.contentManifestDigest !== seal.contentManifestDigest) throw new Error("edition_22_campaign_identity_mismatch");
  return identity;
}
