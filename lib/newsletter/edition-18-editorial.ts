// Editorial draft only. Human visual QA and the operational seal are pending.
export const NEWSLETTER_EDITION_18_CAMPAIGN_KEY = "agenda_motor_2026_12_03";
export const NEWSLETTER_EDITION_18_SUBJECT = "EnduRoc llega a Les Comes: rally en Tenerife y motor en València";
export const NEWSLETTER_EDITION_18_PREHEADER = "Karting en Chiva, clásicos a la vista y planes para el puente.";
export const NEWSLETTER_EDITION_18_INTRO = "El puente trae enduro en Les Comes, automóviles en València, rally en Tenerife y karting en Chiva. Y para el siguiente fin de semana, Retromóvil Madrid ya merece un hueco en la agenda.";

export type NewsletterEdition18Event = {
  category: string;
  title: string;
  meta: string;
  paragraphs: readonly string[];
  cta: string;
  url: string;
  image: string;
  imageAlt: string;
  utmContent: string;
};

export const NEWSLETTER_EDITION_18_EVENTS = [
  {
    category: "Evento destacado · Enduro",
    title: "El enduro toma Les Comes",
    meta: "5–6 diciembre · Les Comes, Súria (Barcelona)",
    paragraphs: [
      "La fiesta de fin de temporada del enduro vuelve a Les Comes los días 5 y 6 de diciembre. Pilotos de diferentes categorías, carreras y espectáculo en un entorno que reúne competición y afición. La organización anuncia acceso gratuito para el público.",
    ],
    cta: "Descubrir EnduRoc",
    url: "https://www.eventomotor.com/evento/enduroc-2026-12-05",
    image: "01-enduroc-les-comes-hero.webp",
    imageAlt: "Recreación editorial fotorrealista generada mediante IA de enduro en montaña; no es una fotografía documental de EnduRoc",
    utmContent: "enduroc_les_comes",
  },
  {
    category: "Feria · Automóvil",
    title: "Tres días para descubrir el automóvil",
    meta: "4–6 diciembre · Feria Valencia",
    paragraphs: [
      "La 28.ª Feria del Automóvil de València reúne novedades, vehículos nuevos, km 0 y de ocasión en un formato concentrado de viernes a domingo. La organización anuncia 52 marcas oficiales y más de 4.000 vehículos a la venta.",
    ],
    cta: "Descubrir la feria",
    url: "https://www.eventomotor.com/evento/feria-del-automovil-valencia-2026-12-04",
    image: "02-feria-automovil-valencia.webp",
    imageAlt: "Recreación editorial fotorrealista generada mediante IA de una feria de automóviles; no es una fotografía documental de Feria Valencia",
    utmContent: "feria_automovil_valencia",
  },
  {
    category: "Rally · Tenerife",
    title: "Nueve especiales para vivir el rally",
    meta: "4–5 diciembre · Guía de Isora, Tenerife",
    paragraphs: [
      "Guía de Isora prepara una cita con tres tramos cronometrados que se disputarán en tres ocasiones. Tras las verificaciones y la ceremonia de salida del viernes, el sábado 5 llega la competición con 78,84 kilómetros contra el cronómetro.",
    ],
    cta: "Ver el rally",
    url: "https://www.eventomotor.com/evento/rallye-guia-de-isora-2026-12-04",
    image: "03-rallye-guia-isora.webp",
    imageAlt: "Recreación editorial fotorrealista generada mediante IA de rally en asfalto de montaña; no es una fotografía documental de Guía de Isora",
    utmContent: "rallye_guia_isora",
  },
  {
    category: "Karting · Chiva",
    title: "El karting enciende el puente",
    meta: "5–6 diciembre · Circuito Internacional Lucas Guerrero, Chiva (Valencia)",
    paragraphs: [
      "El Circuito Internacional Lucas Guerrero recibe la sexta edición del LeCont Trophy, con actividad de karting durante el fin de semana del 5 y 6 de diciembre. Una oportunidad para seguir de cerca la competición sobre cuatro ruedas.",
    ],
    cta: "Seguir el karting",
    url: "https://www.eventomotor.com/evento/vi-lecont-trophy-chiva-2026-12-05",
    image: "04-lecont-trophy-chiva.webp",
    imageAlt: "Recreación editorial fotorrealista generada mediante IA de karts en circuito; no es una fotografía documental del LeCont Trophy",
    utmContent: "lecont_trophy_chiva",
  },
  {
    category: "Reserva fecha · Clásicos",
    title: "La próxima semana, los clásicos toman Madrid",
    meta: "11–13 diciembre · IFEMA Madrid",
    paragraphs: [
      "Apunta la siguiente cita: Retromóvil Madrid vuelve a IFEMA del 11 al 13 de diciembre con automóviles y motocicletas clásicos, restauración y coleccionismo. La edición prepara un homenaje especial al Pegaso Z-102 por su 75.º aniversario.",
    ],
    cta: "Guardar la fecha",
    url: "https://www.eventomotor.com/evento/retromovil-madrid-2026-12-11",
    image: "05-retromovil-madrid.webp",
    imageAlt: "Recreación editorial fotorrealista generada mediante IA de automóviles clásicos; no es una fotografía documental de Retromóvil Madrid",
    utmContent: "retromovil_madrid",
  },
] as const satisfies readonly NewsletterEdition18Event[];

export const NEWSLETTER_EDITION_18_PLANNED_IMAGES = [
  { file: "01-enduroc-les-comes-hero.webp", width: 1200, height: 675 },
  { file: "02-feria-automovil-valencia.webp", width: 800, height: 500 },
  { file: "03-rallye-guia-isora.webp", width: 800, height: 500 },
  { file: "04-lecont-trophy-chiva.webp", width: 800, height: 500 },
  { file: "05-retromovil-madrid.webp", width: 800, height: 500 },
  { file: "06-madrid-expo-camper.webp", width: 800, height: 500 },
] as const;

export function edition18TrackedUrl(url: string, utmContent: string): string {
  const tracked = new URL(url);
  tracked.searchParams.set("utm_source", "la_agenda_motor");
  tracked.searchParams.set("utm_medium", "email");
  tracked.searchParams.set("utm_campaign", NEWSLETTER_EDITION_18_CAMPAIGN_KEY);
  tracked.searchParams.set("utm_content", utmContent);
  return tracked.toString();
}
