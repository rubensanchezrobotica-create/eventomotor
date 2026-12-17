// Ed20 editorial copy only. No campaign, recipient or provider actions.
export const NEWSLETTER_EDITION_20_CAMPAIGN_KEY = "agenda_motor_2026_12_17";
export const NEWSLETTER_EDITION_20_SUBJECT = "Arguis, papanoeladas moteras y ocho horas en el Jarama";
export const NEWSLETTER_EDITION_20_PREHEADER = "Arguis, Llanes y enduro en Guadalajara. Pingüinos cambia de precio el lunes.";
export const NEWSLETTER_EDITION_20_PREHEADERS = {"national": "Arguis, Llanes y enduro en Guadalajara. Pingüinos cambia de precio el lunes.", "madrid": "Arguis, solidaridad sobre dos ruedas en Alcorcón y ocho horas de resistencia en el Jarama."} as const;
export const NEWSLETTER_EDITION_20_INTROS = {"national": "Una reunión invernal con historia, una caravana motera navideña en Asturias y competición de enduro en Guadalajara. En el Jarama, una carrera de ocho horas despedirá el año. Y ya miramos hacia las grandes citas de enero.", "madrid": "La tradición motera de Arguis abre un fin de semana que, en Madrid, combina la solidaridad de Alcorcón con ocho horas de resistencia en el Jarama. Y ojo al cambio de precio de Pingüinos."} as const;
export const NEWSLETTER_EDITION_20_OFFICIAL_GUADALAJARA_URL = "https://fcmm.net/la-san-silvestre-endurera-vuelve-a-guadalajara-para-despedir-2026/";
export type NewsletterEdition20Event = {
  label: string;
  title: string;
  date: string;
  place: string;
  body: string;
  cta: string;
  url: string;
  image: string;
  imageAlt: string;
};
const winterEnduranceJarama = {
  label: "Resistencia · Madrid",
  title: "Ocho horas para despedir la temporada en el Jarama",
  date: "Sábado 19 diciembre",
  place: "Circuito de Madrid Jarama – RACE · 12:00",
  body: "El último desafío del calendario deportivo del circuito enfrenta a los equipos a ocho horas de carrera, relevos, paradas y estrategia. La prueba arranca a mediodía y cuenta con actividades para el público.",
  cta: "Descubrir la Winter Endurance",
  url: "https://www.eventomotor.com/evento/winter-endurance-jarama-san-sebastian-reyes-2026-12-19?utm_source=la_agenda_motor&utm_medium=email&utm_campaign=agenda_motor_2026_12_17&utm_content=winter_endurance_jarama",
  image: "05-winter-endurance-jarama.webp",
  imageAlt: "Recreación editorial fotorrealista, no documental: coches de resistencia en una curva de un circuito español"
} as const satisfies NewsletterEdition20Event;

export const NEWSLETTER_EDITION_20_EVENTS = {
  "national": [
    {
      "label": "Concentración · Huesca",
      "title": "Arguis, el espíritu de la moto en invierno",
      "date": "18–20 diciembre",
      "place": "Arguis, Huesca",
      "body": "Viajeros, motos y conversaciones alrededor de la hoguera: la 53.ª Reunión Invernal de Arguis reúne a los aficionados al mototurismo en pleno Pirineo. El plazo anticipado ha terminado; si ya tienes inscripción, consulta las indicaciones del organizador antes de viajar.",
      "cta": "Ver la Reunión Invernal",
      "url": "https://www.eventomotor.com/evento/53-reunion-invernal-arguis-2026-12-18?utm_source=la_agenda_motor&utm_medium=email&utm_campaign=agenda_motor_2026_12_17&utm_content=arguis",
      "image": "01-arguis-hero.webp",
      "imageAlt": "Recreación editorial fotorrealista, no documental: motos viajeras y una reunión invernal junto a una hoguera en un paisaje de montaña"
    },
    {
      "label": "Concentración · Asturias",
      "title": "Llanes se viste de Papá Noel sobre dos ruedas",
      "date": "Sábado 19 diciembre",
      "place": "Llanes, Asturias · 11:00",
      "body": "La quinta edición de la Papanoelada Motera se reúne junto al Ayuntamiento y recorre localidades del concejo. Una forma diferente de vivir la Navidad en la costa asturiana.",
      "cta": "Ver la Papanoelada de Llanes",
      "url": "https://www.eventomotor.com/evento/v-papanoelada-motera-de-llanes-2026-12-19?utm_source=la_agenda_motor&utm_medium=email&utm_campaign=agenda_motor_2026_12_17&utm_content=papanoelada_llanes",
      "image": "02-papanoelada-llanes.webp",
      "imageAlt": "Recreación editorial fotorrealista, no documental: una caravana de motoristas con ropa navideña en una localidad costera del norte de España"
    },
    {
      "label": "Enduro · Guadalajara · Para ver en directo",
      "title": "La San Silvestre Endurera cierra el año a pleno gas",
      "date": "19–20 diciembre",
      "place": "Recinto Ferial, Guadalajara",
      "body": "El sábado salen las categorías de clásicas, trail e infantil. El domingo, cuatro horas de resistencia por parejas con 225 equipos inscritos. Plan para disfrutar como público: el plazo de inscripción de pilotos ha terminado.",
      "cta": "Consultar el programa oficial",
      "url": "https://fcmm.net/la-san-silvestre-endurera-vuelve-a-guadalajara-para-despedir-2026/",
      "image": "03-san-silvestre-endurera.webp",
      "imageAlt": "Recreación editorial fotorrealista, no documental: un piloto de enduro en un recorrido de tierra en invierno"
    },
    winterEnduranceJarama,
    {
      "label": "Próxima cita · Valladolid",
      "title": "Pingüinos 2027: el precio cambia el lunes",
      "date": "13–17 enero 2027",
      "place": "Valladolid",
      "body": "Si tienes pensado viajar a Pingüinos, este domingo 20 termina el tramo de inscripción online a 41,10 € (gastos incluidos). Desde el lunes 21 serán 46,10 €, siempre que queden plazas.",
      "cta": "Ver Pingüinos 2027",
      "url": "https://www.eventomotor.com/evento/pinguinos-2027-01-13?utm_source=la_agenda_motor&utm_medium=email&utm_campaign=agenda_motor_2026_12_17&utm_content=pinguinos",
      "image": "06-pinguinos-2027.webp",
      "imageAlt": "Recreación editorial fotorrealista, no documental: motos de viaje aparcadas en una concentración invernal"
    }
  ],
  "madrid": [
    {
      "label": "Concentración · Huesca",
      "title": "Arguis, el espíritu de la moto en invierno",
      "date": "18–20 diciembre",
      "place": "Arguis, Huesca",
      "body": "Viajeros, motos y conversaciones alrededor de la hoguera: la 53.ª Reunión Invernal de Arguis reúne a los aficionados al mototurismo en pleno Pirineo. El plazo anticipado ha terminado; si ya tienes inscripción, consulta las indicaciones del organizador antes de viajar.",
      "cta": "Ver la Reunión Invernal",
      "url": "https://www.eventomotor.com/evento/53-reunion-invernal-arguis-2026-12-18?utm_source=la_agenda_motor&utm_medium=email&utm_campaign=agenda_motor_2026_12_17&utm_content=arguis",
      "image": "01-arguis-hero.webp",
      "imageAlt": "Recreación editorial fotorrealista, no documental: motos viajeras y una reunión invernal junto a una hoguera en un paisaje de montaña"
    },
    {
      "label": "Concentración · Madrid",
      "title": "Alcorcón, una tarde de motos y solidaridad",
      "date": "Sábado 19 diciembre",
      "place": "Recinto Ferial de Alcorcón · 16:30",
      "body": "La tercera Papanoelada Solidaria arranca con actividades a las 16:30 y una ruta motera a las 18:00. No requiere inscripción previa. Se recogen juguetes nuevos y material escolar para niños y niñas del Sáhara.",
      "cta": "Ver la Papanoelada de Alcorcón",
      "url": "https://www.eventomotor.com/evento/iii-papanoelada-solidaria-alcorcon-2026-12-19?utm_source=la_agenda_motor&utm_medium=email&utm_campaign=agenda_motor_2026_12_17&utm_content=papanoelada_alcorcon",
      "image": "04-papanoelada-alcorcon.webp",
      "imageAlt": "Recreación editorial fotorrealista, no documental: motoristas en un encuentro navideño solidario con recogida de juguetes"
    },
    winterEnduranceJarama,
    {
      "label": "Próxima cita · Valladolid",
      "title": "Pingüinos 2027: el precio cambia el lunes",
      "date": "13–17 enero 2027",
      "place": "Valladolid",
      "body": "Si tienes pensado viajar a Pingüinos, este domingo 20 termina el tramo de inscripción online a 41,10 € (gastos incluidos). Desde el lunes 21 serán 46,10 €, siempre que queden plazas.",
      "cta": "Ver Pingüinos 2027",
      "url": "https://www.eventomotor.com/evento/pinguinos-2027-01-13?utm_source=la_agenda_motor&utm_medium=email&utm_campaign=agenda_motor_2026_12_17&utm_content=pinguinos",
      "image": "06-pinguinos-2027.webp",
      "imageAlt": "Recreación editorial fotorrealista, no documental: motos de viaje aparcadas en una concentración invernal"
    }
  ]
} as const satisfies Record<"national" | "madrid", readonly NewsletterEdition20Event[]>;
export const NEWSLETTER_EDITION_20_AGENDA_URL = "https://www.eventomotor.com/?utm_source=la_agenda_motor&utm_medium=email&utm_campaign=agenda_motor_2026_12_17&utm_content=agenda_completa";

export const NEWSLETTER_EDITION_20_PLANNED_IMAGES = [
  { file: "01-arguis-hero.webp", width: 1200, height: 675 },
  { file: "02-papanoelada-llanes.webp", width: 800, height: 500 },
  { file: "03-san-silvestre-endurera.webp", width: 800, height: 500 },
  { file: "04-papanoelada-alcorcon.webp", width: 800, height: 500 },
  { file: "05-winter-endurance-jarama.webp", width: 800, height: 500 },
  { file: "06-pinguinos-2027.webp", width: 800, height: 500 },
] as const;
