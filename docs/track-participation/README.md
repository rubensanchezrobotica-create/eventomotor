# Pista 2027 · infraestructura y release

La decisión editorial vive en `public.event_track_participation`, vinculada por ID text a `public.events`. Las fichas generales conservan su propio estado. La vista `public.eligible_track_events` compara la huella y aplica visibilidad, estado, familia y admisión antes de devolver datos al servidor.

## Operación

- `APPROVED` exige evidencia HTTPS de una actividad participativa con vehículo propio. El alquiler puede ser opcional.
- `HOLD` documenta incertidumbre material. `EXCLUDED` documenta una convocatoria fuera de la intención participativa.
- La huella v1 cubre identidad estructurada, fechas efectivas, circuito, vehículo, disciplina, campeonato, organizador, ID de fuente y enlaces críticos. Ediciones de imagen y texto conservan la huella. Un cambio comprobado de condiciones en una URL estable exige revisión y suspensión editorial si procede.
- La vista usa `security_invoker` y la tabla tiene RLS. Las credenciales y los motivos de revisión quedan en servidor. La migración revoca permisos de los objetos nuevos sin cambiar los privilegios de tablas existentes ni los valores globales.
- La aplicación exige respuesta completa del lector. Timeout, fallo de esquema, permisos y transporte se propagan como error HTTP. La lectura se resuelve antes de devolver JSX. Mantener el catálogo fuera de un límite de Suspense o `loading.tsx` que pueda adelantar cabeceras.

## Secuencia de autorización

1. Autorizar únicamente `sql/01-propuesta-esquema.sql` por SHA-256. Aplicarla mediante el mecanismo DBA habitual y confirmar tabla vacía. Mirar ACL efectivos, RLS y Data API con las tres identidades localmente validadas. Las comprobaciones de producción del Data API son de lectura.
2. Autorizar por separado el manifiesto y snapshot RAW43 custodiados en Ops. Verificar los dos SHA, abrir transacción, ejecutar 02, vincular los 160 valores originales y ejecutar 03. Validar 125 aprobados, 21 pendientes y 14 excluidos. La vista devuelve 10 coches y 115 motos iniciales. Conservar el `RETURNING` real. El replay idéntico inserta 0 y cualquier drift aborta toda la operación.
3. Probar primero Rodadas en Preview protegida con `PISTA_RODADAS_2027=1`. Por defecto ambas rutas se mantienen 404. Las activaciones del candidato conservan `noindex, nofollow`, y el sitemap y enlaces de 2026 quedan intactos.
4. En una segunda autorización, publicar Rodadas con canonical propio, indexación y su única entrada de sitemap. Añadir los enlaces editoriales aprobados y verificar SSR, HTTP de error, filtros, ItemList, móvil y el archivo de 2026.
5. Repetir de forma independiente para Trackdays con `PISTA_TRACKDAYS_2027=1`.
6. Adoptar la decisión editorial en Radar. El flujo normal sobre `events` sigue INSERT-only. Guardar evidencia exacta y clasificar con el control autorizado. Verificar SSR después de un INSERT. Una decisión ausente o incierta mantiene el registro fuera de la landing.

## Reversión

Desactivar solo la familia afectada y revertir su sitemap y enlaces de publicación cuando corresponda. Para una revisión editorial usar 09 con snapshots y guarda. Para la carga inicial usar 04 y 05 con el `RETURNING` exacto de la intervención. Una revisión posterior distinta bloquea esa reversión. Para retirar el esquema, verificar ausencia de consumidores y decisiones y usar la propuesta 11 con autorización DBA. La FK restringe el borrado físico mientras exista una decisión asociada.

Los snapshots y credenciales de los entornos quedan fuera del repositorio. La prueba PostgREST autenticada usó PostgreSQL aislado. La verificación contra el Data API gestionado de producción permanece como condición posterior a la migración autorizada.
