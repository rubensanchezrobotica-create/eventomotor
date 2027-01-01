// Ed22 editorial copy only. No campaign, recipient or provider actions.
export const NEWSLETTER_EDITION_22_CAMPAIGN_KEY = "agenda_motor_2027_01_01";
export const NEWSLETTER_EDITION_22_SUBJECT = "Arranca 2027: motos, clásicos y La Leyenda";
export const NEWSLETTER_EDITION_22_PREHEADER = "Cabalgata motera en Guadalajara, clásicos en Úbeda, tandas en Cartagena y la invernal de Cantalejo.";
export const NEWSLETTER_EDITION_22_PREHEADERS = {
  "national": "Cabalgata motera en Guadalajara, clásicos en Úbeda, tandas en Cartagena y la invernal de Cantalejo.",
  "madrid": "Cabalgata cerca de Madrid, encuentro solidario en Pozuelo, un regalo en el Jarama y La Leyenda."
} as const;
export const NEWSLETTER_EDITION_22_INTROS = {
  "national": "¡Feliz 2027! El primer fin de semana del año llega con planes para disfrutar de coches y motos fuera y dentro de los circuitos. También te adelantamos una de las grandes citas invernales de enero, por si quieres preparar la próxima escapada.",
  "madrid": "¡Feliz 2027! Arrancamos el año con una cabalgata motera a un paso de Madrid, una mañana de clásicos y solidaridad en Pozuelo y una idea de regalo para quien disfruta conduciendo. Y si tienes moto, Cantalejo te espera la semana que viene."
} as const;
export type NewsletterEdition22Event = {label:string;title:string;date:string;place:string;body:string;cta:string;url:string;image:string;imageAlt:string;};
export const NEWSLETTER_EDITION_22_EVENTS = {
  "national": [
    {
      "label": "Cabalgata motera · Guadalajara",
      "title": "Los Reyes llegan sobre dos ruedas a Las Castillas",
      "date": "Sábado 2 enero · 19:30",
      "place": "Torrejón del Rey, Guadalajara",
      "body": "La comitiva real irá escoltada por motoristas. El grupo se reúne a las 19:00 frente al CEIP Las Castillas, en la calle Río Jarama, y sale a las 19:30. La organización señala la glorieta de Río Júcar, junto al Club Social, como uno de los puntos para verla. Llegada prevista a las 20:00.",
      "cta": "Consultar recorrido oficial",
      "url": "https://www.castillasavanza.com/cabalgatamotera/",
      "image": "01-cabalgata.webp",
      "imageAlt": "Recreación editorial, no documental: una comitiva de motos en una avenida con iluminación navideña"
    },
    {
      "label": "Clásicos · Jaén · Para disfrutar como público",
      "title": "Clásicos bajo las luces de Úbeda",
      "date": "Sábado 2 enero · 18:00–20:30",
      "place": "Úbeda, Jaén",
      "body": "Los coches clásicos recorrerán las calles comerciales de la ciudad bajo el alumbrado navideño. A las 20:00 está prevista una parada expositiva en la calle Obispo Cobos, una buena ocasión para detenerse a ver los vehículos.",
      "cta": "Ver programa de Turismo Úbeda",
      "url": "https://www.turismodeubeda.com/evento/concentracion-de-coches-clasicos/",
      "image": "02-ubeda.webp",
      "imageAlt": "Recreación editorial, no documental: vehículos clásicos en una calle andaluza iluminada por Navidad"
    },
    {
      "label": "Tandas de motos · Murcia · Para pilotos",
      "title": "Los primeros kilómetros del año en Cartagena",
      "date": "2–5 enero",
      "place": "Circuito de Cartagena, Murcia",
      "body": "Rehm Race Days arranca el año con cuatro jornadas de tandas de motos. El circuito anuncia actividad desde el sábado a las 09:00 hasta el martes a las 15:00. Si quieres rodar, consulta la información y las condiciones del organizador; no es una carrera para espectadores.",
      "cta": "Ver las tandas en EventoMotor",
      "url": "https://www.eventomotor.com/evento/rehm-race-days-cartagena-i-2027-01-02?utm_source=la_agenda_motor&utm_medium=email&utm_campaign=agenda_motor_2027_01_01&utm_content=cartagena",
      "image": "03-cartagena.webp",
      "imageAlt": "Recreación editorial, no documental: una moto deportiva rodando en un circuito español"
    },
    {
      "label": "Próxima cita · Segovia",
      "title": "La Leyenda Continúa, a pocos días de arrancar",
      "date": "7–10 enero 2027",
      "place": "Cantalejo, Segovia",
      "body": "La 44.ª concentración invernal reúne rutas, motos clásicas y exhibiciones. Si piensas acercarte, el organizador anuncia que la inscripción online termina al comenzar el jueves 7, a las 00:00. Consulta programa e inscripción antes de salir.",
      "cta": "Ver La Leyenda Continúa 2027",
      "url": "https://www.eventomotor.com/evento/la-leyenda-continua-cantalejo-2027-01-07?utm_source=la_agenda_motor&utm_medium=email&utm_campaign=agenda_motor_2027_01_01&utm_content=la_leyenda",
      "image": "06-leyenda.webp",
      "imageAlt": "Recreación editorial, no documental: motos de viaje y motoristas en una reunión invernal castellana"
    }
  ],
  "madrid": [
    {
      "label": "Cabalgata motera · Guadalajara",
      "title": "Los Reyes llegan sobre dos ruedas a Las Castillas",
      "date": "Sábado 2 enero · 19:30",
      "place": "Torrejón del Rey, Guadalajara",
      "body": "La comitiva real irá escoltada por motoristas. El grupo se reúne a las 19:00 frente al CEIP Las Castillas, en la calle Río Jarama, y sale a las 19:30. La organización señala la glorieta de Río Júcar, junto al Club Social, como uno de los puntos para verla. Llegada prevista a las 20:00.",
      "cta": "Consultar recorrido oficial",
      "url": "https://www.castillasavanza.com/cabalgatamotera/",
      "image": "01-cabalgata.webp",
      "imageAlt": "Recreación editorial, no documental: una comitiva de motos en una avenida con iluminación navideña"
    },
    {
      "label": "Clásicos solidarios · Madrid",
      "title": "Operación Kilo: clásicos con un propósito",
      "date": "Domingo 3 enero · 10:00–14:00",
      "place": "Pozuelo de Alarcón · C/ Luis Buñuel, 1",
      "body": "La convocatoria de los clubes anuncia coches, motos y otros vehículos históricos junto a Chanoe Garage Club, en Ciudad de la Imagen. Los aficionados que exponen vehículos aportan alimentos no perecederos. Si vas como visitante, consulta el texto de la convocatoria para confirmar el lugar (no su mapa).",
      "cta": "Consultar la convocatoria",
      "url": "https://www.miclasico.com/calendario/concentraciones-de-coches/xii-encuentro-solidario-de-vehiculos-clasicos-e-historicos",
      "image": "04-pozuelo.webp",
      "imageAlt": "Recreación editorial, no documental: un encuentro solidario de vehículos clásicos"
    },
    {
      "label": "Idea de Reyes · Madrid · Para conductores",
      "title": "Un regalo para quien prefiere conducir",
      "date": "Domingo 3 enero · 09:00–14:00",
      "place": "Circuito de Madrid Jarama – RACE",
      "body": "La escuela de conducción ofrece una mañana de perfeccionamiento con sus propios coches. La próxima fecha que anuncia es el domingo 3; también dispone de una tarjeta regalo en PDF sin fecha cerrada. Consulta condiciones y disponibilidad directamente.",
      "cta": "Consultar el curso y la tarjeta regalo",
      "url": "https://jarama.org/particulares/cursos-de-conduccion/curso-de-perfeccionamiento",
      "image": "05-jarama.webp",
      "imageAlt": "Recreación editorial, no documental: un turismo en una pista de entrenamiento de conducción"
    },
    {
      "label": "Próxima cita · Segovia",
      "title": "La Leyenda Continúa, a pocos días de arrancar",
      "date": "7–10 enero 2027",
      "place": "Cantalejo, Segovia",
      "body": "La 44.ª concentración invernal reúne rutas, motos clásicas y exhibiciones. Si piensas acercarte, el organizador anuncia que la inscripción online termina al comenzar el jueves 7, a las 00:00. Consulta programa e inscripción antes de salir.",
      "cta": "Ver La Leyenda Continúa 2027",
      "url": "https://www.eventomotor.com/evento/la-leyenda-continua-cantalejo-2027-01-07?utm_source=la_agenda_motor&utm_medium=email&utm_campaign=agenda_motor_2027_01_01&utm_content=la_leyenda",
      "image": "06-leyenda.webp",
      "imageAlt": "Recreación editorial, no documental: motos de viaje y motoristas en una reunión invernal castellana"
    }
  ]
} as const satisfies Record<"national" | "madrid", readonly NewsletterEdition22Event[]>;
export const NEWSLETTER_EDITION_22_AGENDA_URL = "https://www.eventomotor.com/calendario?utm_source=la_agenda_motor&utm_medium=email&utm_campaign=agenda_motor_2027_01_01&utm_content=agenda_completa";
export const NEWSLETTER_EDITION_22_PLANNED_IMAGES = [
  {
    "file": "01-cabalgata.webp",
    "width": 1200,
    "height": 675
  },
  {
    "file": "02-ubeda.webp",
    "width": 800,
    "height": 500
  },
  {
    "file": "03-cartagena.webp",
    "width": 800,
    "height": 500
  },
  {
    "file": "04-pozuelo.webp",
    "width": 800,
    "height": 500
  },
  {
    "file": "05-jarama.webp",
    "width": 800,
    "height": 500
  },
  {
    "file": "06-leyenda.webp",
    "width": 800,
    "height": 500
  }
] as const;
