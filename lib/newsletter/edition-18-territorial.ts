export type NewsletterEdition18ContentVariant = "national" | "madrid";

export const NEWSLETTER_EDITION_18_TERRITORIAL_MODULES = {
  "comunidad-de-madrid": {
    variant: "madrid",
    title: "Un puente para viajar sobre ruedas",
    meta: "4–8 diciembre · IFEMA Madrid",
    paragraphs: [
      "IFEMA Madrid reúne campers, autocaravanas, caravanas y equipamiento para disfrutar del turismo sobre ruedas. Madrid Expo Camper & Caravan se celebra del 4 al 8 de diciembre, con exposición comercial, actividades y experiencias para los visitantes.",
    ],
    cta: "Descubrir Expo Camper",
    url: "https://www.eventomotor.com/evento/madrid-expo-camper-caravan-2026-12-04",
    image: "06-madrid-expo-camper.webp",
    imageAlt: "Recreación editorial fotorrealista generada mediante IA de campers en una feria; no es una fotografía documental de Madrid Expo Camper & Caravan",
    utmContent: "madrid_expo_camper",
  },
} as const;

export function newsletterEdition18ContentVariantForRegion(
  regionSlug: string | null | undefined,
): NewsletterEdition18ContentVariant {
  return regionSlug === "comunidad-de-madrid" ? "madrid" : "national";
}

export function newsletterEdition18TerritorialModuleForRegion(
  regionSlug: string | null | undefined,
) {
  return regionSlug === "comunidad-de-madrid"
    ? NEWSLETTER_EDITION_18_TERRITORIAL_MODULES["comunidad-de-madrid"]
    : null;
}
