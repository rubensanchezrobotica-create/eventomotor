export type NewsletterEdition20ContentVariant = "national" | "madrid";
export function newsletterEdition20ContentVariantForRegion(regionSlug: string | null | undefined): NewsletterEdition20ContentVariant {
  return regionSlug === "comunidad-de-madrid" ? "madrid" : "national";
}
