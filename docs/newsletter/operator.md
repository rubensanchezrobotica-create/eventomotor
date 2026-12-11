# Operador local de La Agenda Motor

Este operador reutiliza el contenido **sellado de cada edición**. Ed01–Ed18 conservan sus runners y RPC. Desde Ed19, el runner común V3 conserva el contrato de identidad, consentimiento, claim y reconciliación. No programa envíos ni ejecuta acciones reales por sí solo.

Para futuras ediciones, la [hoja semanal V3.1](operator-v31-weekly.md) describe la configuración opcional de cuota y el estado del flujo de tres aprobaciones. No se aplica a Ed19 ni a operaciones históricas.

## Estructura y límites

- Código: `scripts/newsletter-operator/{operator.ps1,cli.mjs,http.mjs,edition-bridge.cjs,core.mjs}`.
- Cada ejecución apunta al worktree `eventomotor-newsletter-edition-NN` (o `-Worktree` explícito). El worktree operador puede estar en otra rama; no modifica el checkout principal ni Ed15.
- El puente carga el contenido canónico y valida manifiesto, bytes locales, hashes HTML/texto de ambas variantes y opacidad local del header usando la implementación de la edición. Las ediciones históricas conservan la convención previa de exports y CLI; las nuevas declaran el contrato V3 indicado abajo. Un contrato incompleto falla cerrado.
- `preview` vuelve a GET de assets públicos (200, MIME, SHA256, sin redirects) y enlaces UTM, y llama a la RPC de preview read-only. Cada GET consume o cancela su cuerpo con timeout activo hasta cerrarlo, también si falla un gate HTTP, para no dejar conexiones abiertas. `status` hace solo el preview de campaña. `audit` usa la RPC de auditoría. `report` combina ambas.
- `test` exige campaña inexistente y conserva el sender protegido, destinatario fijo y su confirmación. `prepare` y `send` invocan una única vez el runner correspondiente; V3 usa un único runner común y no admite sobreescritura de `--limit`. Ante error o incertidumbre: **solo auditoría, jamás reenviar**.
- `allowRetry:false`, consentimiento, bajas y supresiones, snapshot exacto, lock local, autorizaciones independientes y reconciliación 100% accepted permanecen obligatorios. V3 añade una transición SQL atómica de `prepared` a `sending` **antes del primer claim**: dos máquinas no pueden empezar el mismo envío desde dos auditorías aparentemente válidas. Incluso si el operador se interrumpe antes del primer correo, no se puede reiniciar como un envío nuevo.

## Capacidad y cuota desde Ed19

| Edición | Contrato | Máximo | Ejecución |
|---|---|---:|---|
| 1–18 | Histórico, implícito `legacy-500` | 500 | Runner, RPC y timeout previos |
| 19+ | Explícito `newsletter-v3` | 2.000 | Runner común; cuota verificada antes de PREPARE y SEND |

`status`, `preview`, `audit` y `report` exponen los agregados sin mutar. V3 informa ocupación, margen o exceso: aviso al 80%, prioridad al 90%, sin margen al 100%, bloqueo de mutaciones por encima. A exactamente 2.000 todavía puede operar si los demás controles pasan. `status` no consulta Resend; `preview` aporta el diagnóstico de cuota y readiness. La ausencia de una credencial Resend no oculta el tamaño de audiencia en `preview`.

El preflight consulta [GET /usage](https://resend.com/docs/api-reference/usage/retrieve-usage) con la clave ya configurada; no crea ni amplía claves. La cuota mensual incluida debe ser numérica. El límite diario `null` solo se acepta si está explícito en los datos verificables. Restamos tanto el consumo entrante como saliente ya agregado por Resend, y reservamos el mayor de 25 correos, 5% de audiencia o tráfico previsto declarado. No contamos cuotas de futuros reinicios ni capacidad de pago por uso. Si falta cuota, tasa efectiva o margen, falla cerrado. No se toca el plan. La cuota es una observación, no una reserva del proveedor: confirmar carga compartida del equipo antes de operar, aumentar el margen declarado si procede y no solapar campañas ni procesos de alto volumen.

Si Resend devuelve el error documentado de permisos de una clave limitada ([códigos oficiales](https://resend.com/docs/api-reference/errors)), un administrador debe consultar el [panel de uso del mismo equipo](https://resend.com/settings/usage), transcribir solo agregados y aportar un JSON privado mediante `-QuotaEvidence <ruta>`. Hacerlo de nuevo antes de SEND. El archivo debe quedar fuera de Git y no contiene secretos, capturas ni destinatarios. Esta alternativa es una **atestación humana**, no confirmación directa por API. Expira en 5 minutos, se vincula a la campaña y exige indicar el tráfico adicional previsto. No sirve para ocultar 429, clave suspendida/inválida, timeout, respuesta malformada ni falta de cuota.

Esquema de ejemplo (**marcadores, no cifras autorizadas**):

```text
schema: "resend-dashboard-v1"
campaignKey: <clave exacta>
observedAt: <timestamp ISO UTC reciente>
confirmedSameTeam: true
includesPlannedOtherTraffic: true
plannedOtherEmails: <entero agregado previsto>
usage:
  object: "usage"
  emails:
    daily: { used: <entero>, limit: <entero o null explícito si no aplica> }
    monthly: { used: <entero>, limit: <cuota incluida, entero> }
  rate_limit: { limit: <solicitudes por ventana>, duration: "<ventana en ms>ms" }
```

### Ritmo y recuperación de V3

- Secuencial, un destinatario por POST, sin CC/BCC y con token propio e idempotencia por entrega. Hay al menos 501 ms entre inicios de POST y se reserva como mínimo la mitad de la tasa efectiva del equipo, medida con la duración real de ventana de Resend. No se hacen lotes ni paralelismo.
- Planificación conservadora con 3 s por entrega más 2 min de inicio, y reservas adicionales de entrega y auditoría. Con 2.000, 501 ms de suelo implican unos 16 min 42 s solo de ritmo; la simulación con claim 400 ms, transporte 700 ms y persistencia 400 ms tarda unos 50 min lógicos. El presupuesto de planificación es 102 min para una cuenta con tasa suficiente. Son hipótesis de ensayo, no latencias ni SLA de producción.
- SEND: tope duro 120 min y presupuesto monotónico 118 min. No empezar otra entrega si no queda margen para claim, POST, persistencia y auditoría. RPC 15 s, POST 10 s; arranque y PREPARE del runner acotados. El límite duro no se extiende con flags ni con el token de aprobación. Las consultas V3 se limitan además a nivel de RPC.
- 429, timeout, respuesta incierta o fallo de persistencia: detener, conservar el lock y consultar `audit`/`report` sin volver a reclamar ni enviar. `sending` incluso con cero aceptaciones puede indicar inicio consumido. No eliminar el lock para reintentar ni forzar `prepared`. Escalar la revisión de campaña y proveedor por separado. `accepted` significa aceptación por Resend, no llegada a la bandeja de entrada.

### Integración de una nueva edición (sin iniciar campaña)

1. En el worktree canónico, exportar `NEWSLETTER_EDITION_<N>_CAPACITY_POLICY` con `NEWSLETTER_CAPACITY_V3` de `lib/newsletter/capacity-policy.mjs`, además de los mismos exports sellados de identidad, campaña, assets, renders, `prepareEdition<N>Content`, sender protegido y baja. El bridge rechaza omisión, versión desconocida o capacidad incoherente. Una edición nueva no puede usar la fecha histórica de Ed18 ni anterior.
2. Con la identidad sellada y el descriptor anterior, generar un **artefacto de revisión, no instalarlo**: `node scripts/newsletter-operator/render-v3-sql.mjs <descriptor-privado-de-revisión.json>`. El descriptor contiene `{ edition, identity, capacityPolicy }`. La plantilla no es ejecutable tal cual. La generación no conecta con Supabase ni hace una migración. Revisar y aprobar por separado el SQL de la edición antes de cualquier instalación.
3. Las RPC de preview/audit mantienen los cinco argumentos de identidad y retornan también `capacity_policy_version` y `max_recipients`; PREPARE añade los tres conteos esperados y valida el conjunto antes y después en su transacción; `start_send` exige ID, total y variantes del snapshot. La misma política genera las constantes SQL y el bridge compara la política que devuelve realmente la RPC. Los módulos de operador usan las RPC compartidas de claim/reconciliación sin redefinirlas. El filtro SQL y el claim compartido hacen cumplir elegibilidad y consentimiento, incluso si una baja ocurre tras el freeze.
4. Pasar `npm run test:newsletter-operator`, las pruebas focales de la edición y el build de CI. Las pruebas V3 usan PostgreSQL en memoria, fechas ficticias y Resend simulado. No activar una edición nueva con template provisional, cuota no verificada, checks pendientes o sin autorizaciones independientes.

## Configuración única en una consola local de Windows

Desde una PowerShell de la cuenta Windows que realizará las operaciones:

```powershell
$op = 'C:\Users\rsanchez\proyectos\eventomotor-newsletter-operator\scripts\newsletter-operator\operator.ps1'
pwsh -NoProfile -File $op -Action setup
pwsh -NoProfile -File $op -Action credential-status
```

`setup` pide mediante `Read-Host -AsSecureString` la URL de Supabase, su clave `service_role` y la API key de Resend. Guarda únicamente cadenas cifradas con DPAPI del usuario Windows actual en `%USERPROFILE%\AppData\Local\EventoMotor\NewsletterOperator\credentials.json`, fuera del repositorio, con ACL restringida al usuario y SYSTEM. No sobrescribe un almacén existente. No se piden claves en Codex ni se incluyen en argumentos, commits, logs o archivos `.env`. El launcher descifra solo las variables que necesita la acción, las pasa al proceso hijo y las borra en `finally`.

El almacén **no protege contra código que ya se ejecute con la misma cuenta y acceso al mismo DPAPI**. Codex tampoco debe considerarse automáticamente aislado: si su proceso puede abrir el almacén, podría leerlo. Por eso debe usarse solo en un equipo y una sesión de confianza, con código revisado y sin plugins/runners no confiables. El estado actual de acceso se verifica con `credential-status`, sin mostrar valores. Si el sandbox de Codex no puede abrir o descifrar el almacén, la misma orden breve se ejecuta en la PowerShell local del usuario; no se copian grandes scripts ni se reintroducen credenciales semanalmente.

Un proceso de `test`, `prepare` o `send` mantiene un archivo de bloqueo vacío en el directorio del almacén DPAPI durante la operación. Si termina con error o de forma abrupta, el `.lock` **permanece**. No repetir: consultar primero `status`/`audit` y retirar el lock solo tras comprobar que no hay otro proceso en marcha y resolver el estado con revisión humana.

## Uso semanal

```powershell
$op = 'C:\Users\rsanchez\proyectos\eventomotor-newsletter-operator\scripts\newsletter-operator\operator.ps1'
pwsh -NoProfile -File $op -Action status  -Edition 16 -Date 2026-11-19
pwsh -NoProfile -File $op -Action preview -Edition 16 -Date 2026-11-19
pwsh -NoProfile -File $op -Action audit   -Edition 16 -Date 2026-11-19
pwsh -NoProfile -File $op -Action report  -Edition 16 -Date 2026-11-19
```

Las acciones con efectos requieren **autorización humana expresa en esa edición y fase**. Codex no debe deducirla de una petición de revisión o de autorizaciones previas. Además, el operador exige el valor `-Approval` específico:

- `test`: `TEST:<campaignKey>`.
- `prepare`: `PREPARE:<campaignKey>:<contentManifestDigest>`.
- `send`: `SEND:<campaignKey>:<campaignId>:<deliveryCount>`, obtenido de la auditoría congelada actual.

Ejemplo **de forma, no autorización para ejecutarlo**:

```powershell
pwsh -NoProfile -File $op -Action prepare -Edition 16 -Date 2026-11-19 -Approval 'PREPARE:agenda_motor_2026_11_19:<digest-sellado>'
```

El test protegido usa `-Variant madrid` por defecto; la edición puede rechazar otra variante. `-Worktree` permite indicar un worktree sellado distinto de la ruta hermana por defecto. No se pasa `-Approval` en `status`, `preview`, `audit` o `report`.

## Condiciones antes de usar Ed16

1. Ed16 debe estar sellada, revisada humanamente y con su worktree de implementación disponible. La migración/RPC de Ed16 debe instalarse y verificarse por el procedimiento autorizado independiente.
2. Los assets deben estar desplegados; `preview` y `prepare` verifican sus bytes públicos. El test Gmail protegido de Ed16 y los runners de preview, prepare, audit y send-prepared deben seguir el contrato de Ed15 y tener sus pruebas propias.
3. Ejecutar `credential-status` en la sesión que operará, luego `status` y `preview`. No declarar acceso real por una revisión estática.
4. Solicitar aprobación independiente antes de `prepare` y otra antes de `send`. Tras `prepare`, comprobar `audit`; tras `send`, comprobar `report`. Si el resultado es incierto, detenerse y auditar, nunca repetir.

El operador no necesita que Codex vea las claves. Si Codex tiene acceso al almacén y a la red, puede ejecutar la orden corta; si no, el usuario ejecuta la misma orden en su sesión local. No hay envío periódico autónomo.
