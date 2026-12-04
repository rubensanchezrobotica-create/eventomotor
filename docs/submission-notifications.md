# Notificaciones de solicitudes de EventoMotor

## Diagnóstico

La ruta pública anterior guarda la solicitud y luego intenta SMTP. Un fallo de configuración o de envío solo queda en los logs y la respuesta sigue confirmando la recepción de la solicitud. No hay acuse al remitente, seguimiento de entrega ni reintento persistente. El destinatario era EVENT_SUBMISSION_NOTIFY_TO o info@eventomotor.com. La causa concreta de la falta de avisos queda sin confirmar porque la sesión disponible de Vercel no da acceso al entorno Production ni a sus logs. Para resolverla, cotejar el POST de la solicitud con los logs de runtime y la telemetría SMTP sin registrar valores de variables o datos del remitente.

## Flujo y garantías

- La admisión guarda la solicitud y los dos avisos iniciales en una transacción. Dos peticiones idénticas en 24 horas reciben la misma confirmación y generan una fila. Los límites son 5 solicitudes por hora y origen, 2 en 24 horas por destinatario y 25 por hora en conjunto. Las claves de admisión son HMAC sin dirección de correo ni IP en claro.
- La publicación de un borrador de una solicitud guarda ficha, estado importado y notificación en una transacción. Un envío queda pendiente hasta comprobar HTTP 200 y canonical propio de la ficha. Las publicaciones sin solicitud conservan su flujo.
- El worker intenta avisar tras responder al formulario y atiende trabajos pendientes por la ruta programada. El lease impide reclamos simultáneos. Los intentos, resultados y errores redactados se guardan en la cola privada. Se congelan el cuerpo y el destinatario durante un reintento.
- Resend ofrece ID del mensaje, clave de idempotencia y eventos de entrega. Una aceptación no acredita entrega. El webhook dedicado y firmado registra entrega, rebote, bloqueo, fallo o queja. Los datos no se comparten con Newsletter.
- La admisión es deliberadamente limitada, y el worker permite 4 intentos por minuto, 80 en 24 horas y 5 por trabajo. Respeta Retry-After, aplica esperas crecientes y detiene reintentos ambiguos a las 23 horas desde el primer intento de envío. El panel solo permite reintentar un fallo explícito dentro de los límites. Los ambiguos agotados se revisan de forma manual en el proveedor. Bajas y rechazos cortan los trabajos elegibles que todavía no se han enviado.
- El aviso de revisión se encola una vez por solicitud tras 24 horas transcurridas en días de lunes a viernes de Madrid. El umbral no excluye festivos. El panel muestra los pendientes anteriores; no hay envío retroactivo de acuses ni publicaciones.

## Activación posterior y verificación

1. Validar la migración de este cambio y la red de correo en un entorno aislado. La rama trae una cola nueva con RLS y funciones invocables solo desde service_role. El rollback conserva los registros de la cola.
2. En un release autorizado, aplicar la migración y activar el código antes de habilitar EVENT_SUBMISSION_MAIL_ENABLED. Mantener el flag en false en Preview. Los envíos reales requieren además VERCEL_ENV=production.
3. Configurar EVENT_SUBMISSION_INTAKE_SECRET con un valor dedicado de alta entropía de 24 caracteres como mínimo. Configurar EVENT_SUBMISSION_RESEND_API_KEY, EVENT_SUBMISSION_MAIL_FROM, EVENT_SUBMISSION_MAIL_ADMIN y EVENT_SUBMISSION_MAIL_REPLY_TO como buzones individuales para transaccionales. Verificar identidad del dominio, SPF y DKIM según Resend, presupuesto real y cuota del equipo. Usar un remitente exclusivo y una credencial transaccional, idealmente en un equipo separado. El proveedor comparte cuota entre claves del mismo equipo.
4. Configurar la firma EVENT_SUBMISSION_RESEND_WEBHOOK_SECRET y un webhook dedicado a /api/webhooks/submission-notifications para email.delivered, email.bounced, email.complained, email.failed y email.suppressed. Solo se registra un evento cuyo remitente e ID correspondan a ese canal.
5. Provisionar en el programador autorizado una invocación por minuto de GET /api/internal/submission-notifications con Authorization: Bearer CRON_SECRET. Vercel Cron es una opción si el plan permite ese intervalo. Este cambio no activa automáticamente el programador. Confirmar que el job existe y responde sin datos personales antes de habilitar el flag.
6. Activar con un destinatario de prueba previamente autorizado y confirmar dos trabajos tras una solicitud, y un tercero tras una publicación. Verificar que aceptación y entrega se distinguen, revisar los pendientes y comprobar que las herramientas de Newsletter no registran actividad derivada.

## Conciliación de EventoMotor Ops

Tras verificar la ficha pública, conciliar la solicitud pendiente o revisada desde su panel con el ID exacto del evento. El panel utiliza PATCH /api/admin/submissions con autorización administrativa y un cuerpo con id de solicitud, status=imported y eventId real. También se puede llamar a public.submission_mail_reconcile con el ID de solicitud y evento en la operación administrativa autorizada. El worker exige la ficha pública accesible en ambos casos. Esta operación reemplaza al UPDATE manual de status cuando se quiere habilitar la confirmación. Un cambio suelto a imported no acredita qué ficha se publicó. Los eventos conciliados antes de activar el sistema conservan su estado.

## Rollback operativo

Desactivar EVENT_SUBMISSION_MAIL_ENABLED y pausar la invocación programada. Las solicitudes vuelven a persistir por la vía anterior y SMTP de producción mantiene su comportamiento previo. Conservar cola e intentos para reconciliar envíos aceptados y resultados ambiguos antes de reactivar. La migración no modifica filas existentes ni crea trabajos al aplicarse. Un job en vuelo puede completar su llamada ya iniciada al desactivar el flag; revisar su ID y su estado antes de reintentar. No eliminar la cola ni liberar intentos ambiguos automáticamente.

## Pruebas

npm run test:submission-notifications ejecuta las plantillas y el transporte con mocks, y aplica la migración a PostgreSQL embebido PGlite. Las pruebas utilizan solicitudes y correos sintéticos. Se comprueban admisión, rollback, duplicados, reclamos, rastreo de entrega, estados y procesamiento de avisos sin utilizar credenciales reales.

## Incidencias independientes

**V2.EVENT.DETAIL.POSTER.MOBILE.01**. En Zarzadilla el archivo original está completo. En móvil la ficha recorta el cartel dentro de su marco de 269 px a 390 y de 219 px a 320. Revisar visualización completa y ampliación en ficha con diferentes proporciones y conservar la presentación de las miniaturas. Evidencia en el cierre de CW49.SUBMISSIONS.02. Fuera del cambio de notificaciones.

Referencias operativas: https://resend.com/docs/dashboard/emails/idempotency-keys · https://resend.com/docs/dashboard/webhooks/event-types · https://vercel.com/docs/cron-jobs/manage-cron-jobs
