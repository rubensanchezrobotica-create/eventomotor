export type NewsletterEdition22ContentVariant = "national" | "madrid";
export function newsletterEdition22ContentVariantForRegion(regionSlug: string | null | undefined): NewsletterEdition22ContentVariant {
  return regionSlug === "comunidad-de-madrid" ? "madrid" : "national";
}
