# Ed18 · integración operativa candidata

Estado: CANDIDATE_ONLY. Sello NOT_ACTIVATED. RPC NOT_INSTALLED por este trabajo. No se ha consultado audiencia real, DPAPI, Supabase ni Resend. No se presupone el estado real de campaña: se comprobará por RPC read-only en una fase autorizada posterior.

## Identidad y reproducibilidad

- Fecha operativa y rutas: `2026-12-03`; campaña `agenda_motor_2026_12_03`.
- Fecha editorial visible: `4–6 DICIEMBRE 2026`.
- Asunto: `EnduRoc llega a Les Comes: rally en Tenerife y motor en València`.
- Preheader: `Karting en Chiva, clásicos a la vista y planes para el puente.`
- HTML nacional: `2dd39edd26652a71737ae5792596a1648ae3aec697001e2d81d293c2edf3e6b5`.
- TXT nacional: `00ddb1a2b3f3dbbba8d2d0e5a472a1e52081c5e22f75a387bd05af8d1c3480e4`.
- HTML Madrid: `d629bca5a1c7fc65f03e8312772a75b00dddba9fcdb3b74514f8c192a82939df`.
- TXT Madrid: `5b7f888361d5cf00bae2937c1ba12f0fef66ebdbb693a9d1e90ac270d70304f0`.
- Content manifest digest candidato: `84b3603f04848d94d2412d13b3362c8e98c687faa6f3ee5a5ed70bf6010676ca`.
- Digest de assets independiente: `c175dc0c3ad4660a48e82d1b629258f1cc7a04e5ed5da7fabcc294bdb9fccbfe`.

El calculador `node --import tsx scripts/calculate-newsletter-edition-18-hashes.ts` es local y no llama al digest operativo bloqueado. `--write-candidates` regenera solo artefactos candidatos locales. Ambos validan los ocho archivos de `docs/.../assets` y `public/.../assets` por manifiesto y bytes.

El manifiesto operativo serializa en este orden: `editionKey`, `subject`, `preheader`, `variantMap`, `assets`, `renders`; `JSON.stringify`, codificación UTF-8, SHA-256. Los renders se normalizan de CRLF/CR a LF. El mapa conserva el contrato existente: solo `comunidad-de-madrid` produce `madrid`, todo lo demás `national`. Nacional contiene cinco eventos y Madrid añade únicamente Expo Camper.

Los cuatro archivos `operational-*-candidate.html/txt` usan URLs públicas y no tienen advertencia local. Para obtener hashes estables, contienen el ancla sintética de baja canónica de Ed18, igual que el contrato probado anterior. Son artefactos de hashing NO ENVIABLES directamente. `prepareEdition18Content` valida un token personalizado y rechaza que esa ancla llegue al destinatario. El sender protegido usa una baja sintética distinta y exclusivamente de QA; el runner de suscriptores genera tokens opacos individuales y persiste solo sus hashes. Ninguno se ha enviado.

Los cuatro hashes de `edition-18-content.ts` y su digest operativo siguen como centinelas de ceros. Tener candidatos calculados no activa el sello. Identidad, carga de fuente y acciones del operador fallan cerradas antes de repositorio/proveedor mientras no exista sello válido.

## Mecanismos y RPC

- Módulos Ed18 propios: content/source, campaign/server/repository, snapshot-audit, protected test-send/server.
- CLI canónico: `scripts/send-newsletter-edition-18.ts`; sin flags: preview read-only; `--prepare-only`: freeze único; `--send-prepared`: solo snapshot exacto.
- CLI auditoría: `scripts/audit-newsletter-edition-18.ts --expect-status prepared` o `completed`.
- CLI de prueba: `scripts/send-newsletter-edition-18-test.ts`, Madrid, un destinatario fijo, `[PRUEBA]`, sin CC/BCC y una llamada; requiere autorización específica posterior.
- Test confirm: `SEND-EDITION-18-TEST`; armado: `edition18-protected-gmail-test-2026-12-03`; idempotencia `edition18-madrid-gmail-qa-20261203-v1`.
- Campaign confirm: `SEND-AGENDA-MOTOR-2026-12-03`; armado: `agenda-motor-2026-12-03-manual-send`.

La plantilla `edition-18-rpc-candidate.sql.template` contiene variant/preview/prepare/audit específicos de Ed18 y un guard de instalación que aborta intencionadamente. No copiarla ni ejecutarla en SQL Editor en esta fase. Solo tras autorización expresa de sello e instalación podrá promoverse a migración, retirando el guard, revalidando identidad y aplicando exclusivamente esta RPC.

Auditoría estática SQL: funciones privilegiadas con `search_path=''`, ACL de ejecución solo service_role para preview/prepare/audit; sin cambios de tablas ni DML superior de campañas/suscriptores. Preview y audit no escriben. Prepare exige campaña inexistente, 1–500 elegibles, consentimiento/bajas/supresiones mediante helpers compartidos, cero duplicados/inválidos y variantes coherentes. La unicidad de campaign key y el conflicto bloquean segundo prepare. Se comprueba el snapshot real dentro de la misma transacción; si no coincide con el preflight se lanza excepción y rollback. Auditoría congelada sin recálculo de audiencia ni exposición de PII.

Se mantienen `claim_newsletter_campaign_delivery_v2` y las RPC de reconciliación compartidas, sin redefinirlas ni modificarlas. El claim revalida elegibilidad, bloquea filas, usa `allowRetry=false` y devuelve la variante congelada. El runner no llama preview/prepare durante send-prepared; exige snapshot preparado exacto y no realiza segunda pasada. Respuesta parcial o incierta detiene la ejecución; no se reintenta. Ninguna instalación se declara verificada en producción por existir esta plantilla.

## Operador y promoción al worktree semanal

No se ha cambiado `scripts/newsletter-operator/` ni el almacén DPAPI. El bridge resuelve los exports y CLI Ed18 correctamente en pruebas aisladas. El launcher mantiene todas sus guardas.

El worktree de revisión `eventomotor-newsletter-ed18-operational` y su rama candidata NO son el destino permitido para operaciones reales. El CLI exige basename `eventomotor-newsletter-edition-18` y rama `codex/newsletter-edition-18`. Antes de operar, integrar el commit revisado/sellado mediante el flujo Git autorizado en ese worktree canónico, sin retirar esas restricciones del operador. No se ha modificado dicho worktree en esta fase.

Tras autorización posterior y con ese worktree actualizado, el operador existente admite `credential-status`, `status`, `preview`, `audit`, `report`, `test`, `prepare`, `send`, con `-Edition 18 -Date 2026-12-03` cuando corresponda. En esta fase solo se ha validado con mocks; no se han ejecutado esas acciones reales ni se ha descifrado DPAPI.

Variables del proceso que reutiliza el launcher: `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `NEWSLETTER_RESEND_API_KEY`; para gates `NEWSLETTER_MODE`, `NEWSLETTER_MAIL_TRANSPORT`, `NEWSLETTER_PUBLIC_LAUNCH_ENABLED`, `NEWSLETTER_TEST_RECIPIENT_ALLOWLIST`, `NEWSLETTER_EDITION_18_TEST_SEND_ARMED`, `NEWSLETTER_EDITION_18_CAMPAIGN_ARMED` y los cuatro `NEWSLETTER_EDITION_18_PREPARED_{CAMPAIGN_ID,DELIVERY_COUNT,NATIONAL_COUNT,MADRID_COUNT}`. El launcher existente carga y limpia sus credenciales en memoria. No se crean claves nuevas ni archivos .env.

Autorizaciones futuras, independientes y todavía NO concedidas:

1. Activar sello local con esta identidad y autorizar exclusivamente instalación/verificación RPC Ed18; integrar el commit revisado al worktree canónico. No implica test/prepare/send ni merge automático.
2. Verificar credenciales existentes y campaña por consultas read-only, sin reutilizar cifras de otras ediciones.
3. Test único: `TEST:agenda_motor_2026_12_03`, tras autorización humana específica; esperar recepción/QA.
4. Preflight actualizado y aprobación `PREPARE:agenda_motor_2026_12_03:<digest-sellado>`; freeze una vez, auditoría read-only inmediata.
5. Obtener de auditoría real el ID y recuento congelados para `SEND:agenda_motor_2026_12_03:<campaignId>:<deliveryCount>`; aprobación independiente, envío único y reconciliación final. Ante incertidumbre: STOP, auditoría, nunca retry.

## Validación de esta fase

- Suite Ed18 normal: 48/48 PASS; react-server: 48/48 PASS.
- Regresión operador: 17/17 PASS (incluye cierre de procesos y cuerpos HTTP).
- Regresión campaña compartida: 13/13 normal y 13/13 react-server PASS.
- Typecheck y lint focal PASS.
- Build: compilación y TypeScript PASS; prerender bloqueado por ausencia deliberada de configuración Supabase en páginas públicas ajenas a Ed18 (`/eventos-motor-barcelona`, `/rallyes-valencia-2026`). No se cargan credenciales ni se corrigen esas páginas para forzar el build.
- Pruebas positivas mediante grafo CommonJS exclusivamente en memoria, compilado desde el código real Ed18 con constantes de fixture. Nunca modifica archivos sellados ni añade un bypass de producción. Las pruebas negativas usan módulos reales con centinelas activos y demuestran bloqueo de operador/repositorio/proveedor.
- Los ocho assets, renders/editorial previamente aprobados, operador compartido y ediciones anteriores permanecen inmutables. Única adaptación compartida: tipos de las tres nuevas RPC en `lib/supabase.ts`.

ED18_SEND_GATE=CLOSED. TEST_GMAIL/PRODUCTION_PREPARE/PRODUCTION_SEND=NOT_EXECUTED. No hay audiencia actual obtenida en esta fase.
