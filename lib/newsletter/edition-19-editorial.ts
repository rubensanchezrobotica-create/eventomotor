export const NEWSLETTER_EDITION_19_CAMPAIGN_KEY = "agenda_motor_2026_12_10";
export const NEWSLETTER_EDITION_19_SUBJECT = "Retromóvil, Winter MotorLand y un fin de semana de competición";
export const NEWSLETTER_EDITION_19_PREHEADER = "Clásicos en Madrid, acción en Aragón, solidaridad en Jerez y las últimas carreras del año.";
export const NEWSLETTER_EDITION_19_INTRO = "Retromóvil toma el relevo en IFEMA. El fin de semana también trae drift y tandas en MotorLand, un cierre solidario en Jerez y las últimas citas del año en Serra y Montmeló.";

export type NewsletterEdition19Event = {
  category: string;
  title: string;
  meta: string;
  paragraphs: readonly string[];
  cta: string;
  url: string;
  image: string;
  imageAlt: string;
  utmContent: string;
  extraLink?: { label: string; url: string; utmContent: string };
};

const url = (slug: string) => "https://www.eventomotor.com/evento/" + slug;
const art = (subject: string) => "Recreación editorial fotorrealista, no documental: " + subject;

export const NEWSLETTER_EDITION_19_EVENTS = [
  {
    category: "Evento destacado · Clásicos",
    title: "El legado del automóvil toma Madrid",
    meta: "11–13 diciembre · IFEMA Madrid",
    paragraphs: ["Retromóvil reúne automóviles y motocicletas clásicos, coleccionismo y restauración en IFEMA. Este año destaca el homenaje al Pegaso Z-102 por su 75.º aniversario, con exposiciones y actividades dedicadas a la ingeniería española."],
    cta: "Descubrir Retromóvil",
    url: url("retromovil-madrid-2026-12-11"),
    image: "01-retromovil-madrid-hero.webp",
    imageAlt: art("un deportivo clásico expuesto en una feria"),
    utmContent: "retromovil_madrid",
  },
  {
    category: "Circuito · Aragón",
    title: "MotorLand despide el año a lo grande",
    meta: "12–13 diciembre · MotorLand Aragón, Alcañiz (Teruel)",
    paragraphs: ["Winter MotorLand reúne drift, karting, tandas en circuito y exhibiciones de freestyle motocross durante dos jornadas de actividad. El sábado concentra la actividad de los tres trazados."],
    cta: "Descubrir Winter MotorLand",
    url: url("winter-motorland-2026-12-12"),
    image: "02-winter-motorland.webp",
    imageAlt: art("actividad de circuito en Aragón"),
    utmContent: "winter_motorland",
  },
  {
    category: "Circuito · Jerez",
    title: "Jerez abre sus puertas por una buena causa",
    meta: "12–13 diciembre · Circuito de Jerez–Ángel Nieto",
    paragraphs: ["El circuito cierra su temporada con un fin de semana solidario que reúne drift, slalom, actividad en pista y una jornada de puertas abiertas. La recaudación de las actividades solidarias beneficia a la Asociación Reyes Magos de Jerez."],
    cta: "Descubrir el programa",
    url: url("trofeo-aniversario-jornada-puertas-abiertas-jerez-2026-12-12"),
    image: "03-trofeo-aniversario-jerez.webp",
    imageAlt: art("actividad automovilística en un circuito andaluz"),
    utmContent: "trofeo_aniversario_jerez",
  },
  {
    category: "Montaña · Valencia",
    title: "La montaña decide los últimos títulos",
    meta: "12–13 diciembre · Serra, Valencia",
    paragraphs: ["La histórica Subida al Garbí celebra su 52.ª edición y pone el broche final a la Copa de España de Montaña y al campeonato autonómico valenciano. Un escenario clásico para disfrutar del automovilismo de montaña."],
    cta: "Ver la Subida al Garbí",
    url: url("subida-al-garbi-2026-12-12"),
    image: "04-subida-al-garbi.webp",
    imageAlt: art("un coche de competición en una subida de asfalto"),
    utmContent: "subida_al_garbi",
  },
  {
    category: "Rallysprint · Montmeló",
    title: "Montmeló se convierte en un rally",
    meta: "Domingo 13 diciembre · Circuit de Barcelona-Catalunya, Montmeló",
    paragraphs: ["El RallySprint RACC transforma el Circuit de Barcelona-Catalunya con un recorrido que combina partes de la pista y viales interiores. La competición se celebra el domingo y forma parte de las acciones solidarias vinculadas a La Marató de 3Cat."],
    cta: "Ver el RallySprint",
    url: url("rallysprint-racc-circuit-de-barcelona-catalunya-2026-12-13"),
    image: "05-rallysprint-racc.webp",
    imageAlt: art("un coche de rally en asfalto de circuito"),
    utmContent: "rallysprint_racc",
  },
] as const satisfies readonly NewsletterEdition19Event[];

export const NEWSLETTER_EDITION_19_PLANNED_IMAGES = [
  ...NEWSLETTER_EDITION_19_EVENTS.map(({ image }, i) => ({ file: image, width: i === 0 ? 1200 : 800, height: i === 0 ? 675 : 500 })),
  { file: "06-cross-country-villanueva.webp", width: 800, height: 500 },
] as const;

export function edition19TrackedUrl(value: string, utmContent: string): string {
  const tracked = new URL(value);
  tracked.searchParams.set("utm_source", "la_agenda_motor");
  tracked.searchParams.set("utm_medium", "email");
  tracked.searchParams.set("utm_campaign", NEWSLETTER_EDITION_19_CAMPAIGN_KEY);
  tracked.searchParams.set("utm_content", utmContent);
  return tracked.toString();
}
