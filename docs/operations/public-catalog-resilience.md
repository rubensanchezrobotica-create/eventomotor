# Incidente de disponibilidad · 28/12/2026

## Hechos comprobados

- 09:30–09:35 Europe/Madrid: 4.705 peticiones de eventos en cinco minutos (3.016 HTTP 5xx); 2.229 detalles por slug (641 consultas distintas), 2.476 páginas del catálogo. La red de origen declarada a Supabase era AWS/Vercel en EE. UU. y `node`. Esto es compatible con rastreo de muchas fichas y amplificación SSR, no identifica el solicitante original. No atribuir el incidente a terceros sin registros de entrada de Vercel.
- 09:35–12:30: cero respuestas 200 registradas para eventos. La instancia Nano se actualizó a Micro al mismo precio unitario; a las 12:35 la API y SQL respondían y se verificaron portada, calendario y una ficha en producción. 1.765 filas totales, 1.750 visibles, 1.747 públicas no canceladas, 545 próximas/en curso.

## Cambio acotado

- Una generación del catálogo completo y ordenado se comparte durante 60 s dentro de cada ámbito de ejecución/caché; la caché de datos Next almacena el resultado comprimido como una única entrada (no mezcla páginas de distintas generaciones). En la prueba de Next local se observaron dos ámbitos de caché (render y Route Handler); no se presupone una clave única entre bundles. El tamaño original de la respuesta pública en la captura era 2,62 MB; comprimido en base64, ~541 KB. La función de lectura estricta sigue sin usar este mecanismo.
- Coalescencia de lecturas simultáneas por proceso y pausa de 20 s después de un error. Se desactivan los reintentos automáticos del SDK en las lecturas públicas de catálogo/detalle; timeout total del catálogo 10 s y del detalle 6 s. El caché de datos Next es compartido según el entorno de despliegue; no se garantiza una única lectura simultánea entre regiones/instancias cuando hay un fallo de caché.
- Se conserva la última generación válida hasta 48 h. No se cachean fallos ni una consulta paginada incompleta. Si no queda copia válida, las vistas principales muestran un aviso de indisponibilidad, no se hace pasar una agenda vacía por una lectura correcta.
- Copia de arranque en `data/public-event-catalog-snapshot.json` sólo de la API pública y para el proyecto de producción; contiene proyección de las fichas visibles/no canceladas, sin notas internas, sin suscriptores ni datos de administración; caduca igual que cualquier generación. No es una copia de seguridad de PostgreSQL ni recupera fichas privadas. La portada, calendario y detalle recuperado muestran aviso de copia temporal y fecha. No se resucita un slug que una consulta satisfactoria declare ausente/oculto. El detalle individual mantiene consulta directa y se memoiza entre metadata y render en una petición; en caso de error dispone de la copia válida (si contiene el slug).
- `/api/events` conserva la estructura `{updatedAt, events}` y comunica su estado y fecha de captura mediante cabeceras; 503 cuando no existe catálogo válido. Las rutas que requieren datos estrictos conservan su política de error sin recurrir a datos de respaldo.

## Renovación y despliegue

Después de un despliegue correcto, se puede renovar la copia de arranque con `node scripts/refresh-public-event-catalog-snapshot.mjs` (sólo GET público, sin credenciales). Rechaza respuestas que no sean frescas, timestamps inválidos, catálogo anormalmente pequeño, duplicados, filas ocultas y canceladas. Inspeccionar el diff y los recuentos antes de incorporar la copia en un commit. No escribir en la base ni en la infraestructura. El caché de datos se renueva por tráfico: no necesita un cron nuevo. La copia de arranque no se renueva sola y caduca a las 48 h; no sustituye al caché operativo.

Antes de mezclar: validar TypeScript, pruebas de paginación/visibilidad/contratos, compilación y prueba de carga/fallo sobre servidor local simulado (nunca bombardear producción). Verificar después del despliegue, con una única lectura SQL agregada y una visita por ruta, portada, calendario, detalle no cancelado, visibilidad/cancelación y `/api/events` con estado `fresh`. Revisar logs de Supabase a los 15–60 minutos. Si empeora, revertir el PR sin tocar datos. No imponer límites por ASN de salida de Supabase: revisar el tráfico original en Vercel primero, especialmente ruta, IP en la plataforma, user-agent, bots verificados y frecuencia de las 09:30–09:35. Si procede aplicar límite selectivo al patrón abusivo sin bloquear Googlebot, usuarios normales ni inscripciones; no se introdujo regla WAF aquí.

## Validación local de la rama

- TypeScript y compilación Next 16.2.4 con fixture HTTP local sin credenciales reales; 44 pruebas específicas y 78 de regresión pasan.
- En el ensayo con 1.747 fichas públicas y 545 próximas, 12 peticiones de portada/calendario/API/detalle con caché caliente realizaron cero consultas nuevas al catálogo y tres consultas de detalle (una por visita al detalle).
- Tras forzar HTTP 503 del fixture y esperar el TTL, portada, calendario y Pingüinos devolvieron HTTP 200 con aviso de copia temporal; `/api/events` devolvió 1.747 fichas con estado `stale`. En ese ensayo las lecturas fallidas fueron dos de catálogo y una de detalle, frente a ocho y cuatro, respectivamente, antes de desactivar el reintento del SDK. Las consultas de historias opcionales no se modificaron.

- Al restaurar el fixture, la primera lectura devolvió la copia válida; después de revalidar, la API volvió a `fresh` con las 1.747 fichas. Una lectura completa en cuatro peticiones paginadas (sin escrituras).
