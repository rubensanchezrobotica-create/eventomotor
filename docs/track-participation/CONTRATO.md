# Contrato editorial de participación en pista

## Identidad y estados

Una decisión por `events.id`. Carácter `text`, exactamente como la clave primaria de `public.events`. La familia es `car` o `motorcycle` y exige vehículo estructurado coherente para el alta y para aparecer en el listado. La tabla editorial solo guarda la decisión y su evidencia.

| Decisión | Cuándo se aplica |
|---|---|
| APPROVED | Una convocatoria pública de pista permite participar con vehículo propio. El alquiler puede ser opcional. |
| HOLD | La evidencia deja preguntas materiales de identidad, horario, trazado, agrupamiento, modalidad o admisión. |
| EXCLUDED | La evidencia acredita testing profesional, evento privado, experiencia con vehículo facilitado exclusivamente u otra intención no participativa. |

La admisión editorial se aplica únicamente a las landings 2027. El catálogo general, la disponibilidad de plazas y la clasificación principal se gestionan por sus mecanismos habituales. Una jornada agotada temporalmente puede seguir siendo apta. VIP, Exclusive y Racing requieren leer la convocatoria y sus condiciones.

| Dimensión | Valores |
|---|---|
| Actividad | `OPEN_SESSIONS`, `OPEN_PIT_LANE`, `LEVEL_SESSIONS`, `RIDING_COURSE`, `SESSIONS_AND_COURSE`, `DRIVING_EXPERIENCE`, `PROFESSIONAL_TEST`, `PRIVATE_ACTIVITY`, `UNKNOWN` |
| Admisión | `OWN_VEHICLE`, `OWN_OR_RENTAL`, `PROVIDED_ONLY`, `REQUIREMENTS_PENDING`, `RESTRICTED` |
| Evidencia | HTTPS específica o calendario primario identificable, motivo factual y revisión registrada con timestamptz. |
| Vigencia | SHA-256 de identidad y fuentes `event_fingerprint` y versión de clasificación 1. |

Una decisión aprobada exige una de las cinco actividades participativas y admisión de vehículo propio. La disponibilidad comercial puede enriquecerse en la ficha en otro flujo. El manifiesto registra la fecha operativa de la auditoría. El reloj PostgreSQL registra `reviewed_at` al confirmar por primera vez la carga autorizada. El replay idéntico conserva ese valor.

## Huella y revisión

La huella v1 es SHA-256 de un array JSON tipado y ordenado. Cubre ID, slug, fechas efectiva inicial y final, vehículo, disciplina, campeonato, circuito, ciudad, país, organizador, ID de fuente y URLs de fuente, web oficial, registro, ticketera y organizador. El contrato fija `end_date` nulo como fecha inicial, recorta blancos y normaliza mayúsculas en etiquetas de identidad y tipo. El contrato y el ejemplo son [propuesta SQL](sql/01-propuesta-esquema.sql). Se verificó el mismo valor sobre las 160 filas en PostgreSQL nativo y con un SELECT en producción.

Los estados oculto, aplazado, cancelado o con fecha pendiente impiden la admisión mediante reglas adicionales. La huella ignora imágenes, timestamps de ficha, título, textos, notas y tags. Se usa el slug y el contexto estructurado como identidad. Una corrección ortográfica puede conservar la decisión. Si una edición reutiliza el slug para una entidad distinta o modifica una condición sustantiva únicamente en texto, el editor debe suspender la decisión con guarda explícita aunque la huella siga coincidiendo.

En una URL que no cambia, Radar revisa comunicados, evidencias de admisión y convocatorias cercanas. Programar la revisión de las próximas jornadas en la cadencia existente de Radar y revisar inmediatamente avisos de cambio. Registrar la procedencia y pasar a HOLD si cambia la identidad, el acceso o el vehículo admitido y queda incertidumbre. No hay TTL masivo. La página toma el estado y la huella reales al leer.

## Apoyo operativo

El JSON completo RAW43 es la guarda de cada operación de escritura y su reversión, mientras que la huella reducida determina si una autorización ya aplicada sigue vigente. El manifiesto conserva los SHA por fila y los archivos originales tienen un hash independiente. Las promociones, suspensiones y rollback requieren snapshot esperado de ambos registros y verificación de una sola fila.

La evidencia interna queda reservada al revisor autorizado. El lector de servidor obtiene modalidad y admisión aplicadas al evento para pintar su tarjeta. El motivo, fuente de revisión interna y los campos privados de auditoría se quedan en la base. [Permisos y exposición del Data API de Supabase](https://supabase.com/docs/guides/api/securing-your-api)
