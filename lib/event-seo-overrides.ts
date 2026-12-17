export type EventFaqItem = {
  question: string;
  answer: string;
};

export type EventSeoOverride = {
  seoTitle?: string;
  seoDescription?: string;
  faqItems?: readonly EventFaqItem[];
};

export const LA_BANEZA_EVENT_SLUG = "lxv-gran-premio-la-baneza-2026-08-07";

const EVENT_SEO_OVERRIDES = {
  "retromovil-madrid-2026-12-11": {
    seoTitle: "Retromóvil Madrid 2026: horarios, entradas y programa",
    seoDescription:
      "Del 11 al 13 de diciembre en IFEMA Madrid. Consulta horarios, entradas, exposiciones de coches clásicos, actividades y programa del salón.",
  },
  "pinguinos-2027-01-13": {
    seoTitle: "Pingüinos 2027: fechas e inscripciones en Valladolid",
    seoDescription:
      "Concentración motera Pingüinos del 13 al 17 de enero de 2027. Consulta cómo inscribirte, qué incluye el pack y la información de acampada.",
  },
  "feria-del-automovil-valencia-2026-12-04": {
    seoTitle: "Feria del Automóvil Valencia 2026: horarios y entradas",
    seoDescription:
      "Del 4 al 6 de diciembre en Feria Valencia, de 10:00 a 20:00. Coches nuevos, de ocasión y km 0. Entradas: 6 € online y 8 € en taquilla.",
  },
  "enduroc-2026-12-05": {
    seoTitle: "EnduRoc 2026 en Les Comes: programa y horarios",
    seoDescription:
      "EnduRoc Les Comes, 5 y 6 de diciembre en Súria (Barcelona). Consulta los horarios de las carreras, SuperTrail, Superpole e información para asistir.",
  },
  "rallye-comarca-norte-2026-11-28": {
    seoTitle: "Rally Comarca Norte 2026: horarios, tramos e inscritos",
    seoDescription:
      "Rally Comarca Norte de Gran Canaria, 27 y 28 de noviembre de 2026. Consulta el programa, los 11 tramos cronometrados y los 67 equipos inscritos.",
  },
  "2-ruedas-valencia-2026-11-27": {
    seoTitle: "Salón 2 Ruedas Valencia 2026: horarios y entradas",
    seoDescription:
      "Salón 2 Ruedas del 27 al 29 de noviembre en Feria Valencia. Programa, exhibiciones y pruebas de motos. Entradas: 8 € online y 10 € en taquilla.",
  },
  [LA_BANEZA_EVENT_SLUG]: {
    seoTitle: "Gran Premio de La Bañeza 2026: programa y horarios",
    seoDescription:
      "Consulta las fechas, el programa y todos los horarios del Gran Premio de La Bañeza 2026, del 7 al 9 de agosto, con entrenamientos y carreras.",
    faqItems: [
      {
        question: "¿Cuándo es el Gran Premio de La Bañeza 2026?",
        answer:
          "El LXV Gran Premio de Velocidad Ciudad de La Bañeza se celebra del viernes 7 al domingo 9 de agosto de 2026.",
      },
      {
        question: "¿Dónde se celebra el Gran Premio de La Bañeza?",
        answer:
          "La prueba se disputa en el circuito urbano trazado por las calles de La Bañeza, en la provincia de León.",
      },
      {
        question: "¿Cuándo son los entrenamientos y las carreras?",
        answer:
          "El viernes están previstas las verificaciones y actividades complementarias, el sábado se celebran los entrenamientos cronometrados y el domingo tienen lugar los warm-up y las carreras.",
      },
      {
        question: "¿Qué categorías participan en 2026?",
        answer:
          "El programa incluye Clásicas 2T, Clásicas 4T, EuroTwins y 125GP/Moto3.",
      },
      {
        question: "¿Los horarios pueden sufrir cambios?",
        answer:
          "Sí. Al tratarse de una prueba disputada en un circuito urbano, el organizador indica que los horarios pueden modificarse por necesidades organizativas, de seguridad o por cualquier incidencia. Conviene consultar la fuente oficial antes de desplazarse.",
      },
    ],
  },
} as const satisfies Record<string, EventSeoOverride>;

export function getEventSeoOverride(slug: string | null | undefined): EventSeoOverride | undefined {
  if (!slug) return undefined;
  return EVENT_SEO_OVERRIDES[slug as keyof typeof EVENT_SEO_OVERRIDES];
}

export function buildFaqPageJsonLd(faqItems: readonly EventFaqItem[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqItems.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.answer,
      },
    })),
  };
}
