import type { NewsletterEdition19Event } from "./edition-19-editorial";

export type NewsletterEdition19ContentVariant = "national" | "madrid";
export const NEWSLETTER_EDITION_19_TERRITORIAL_MODULES = {
  "comunidad-de-madrid": {
    category: "Cross Country · Madrid",
    title: "El Cross Country madrileño cierra la temporada",
    meta: "12–13 diciembre · Villanueva del Pardillo, Madrid",
    paragraphs: ["Villanueva del Pardillo acoge las últimas jornadas del Trofeo Comunidad de Madrid de Cross Country, con distintas categorías de motos y los resultados definitivos de la temporada en juego."],
    cta: "Descubrir el Cross Country · sábado",
    url: "https://www.eventomotor.com/evento/cross-country-comunidad-madrid-villanueva-pardillo-sabado-2026-12-12",
    extraLink: {
      label: "Ver la jornada del domingo",
      url: "https://www.eventomotor.com/evento/cross-country-comunidad-madrid-villanueva-pardillo-domingo-2026-12-13",
      utmContent: "cross_country_villanueva_domingo",
    },
    image: "06-cross-country-villanueva.webp",
    imageAlt: "Recreación editorial fotorrealista, no documental: una moto en un trazado de cross country",
    utmContent: "cross_country_villanueva_sabado",
  },
} as const satisfies Record<string, NewsletterEdition19Event>;

export function newsletterEdition19ContentVariantForRegion(regionSlug: string | null | undefined): NewsletterEdition19ContentVariant {
  return regionSlug === "comunidad-de-madrid" ? "madrid" : "national";
}
