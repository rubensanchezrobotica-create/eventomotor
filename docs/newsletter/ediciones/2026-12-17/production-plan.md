# Ed20 · La Agenda Motor · 18–20 diciembre 2026

**BORRADOR — NO INSTALAR SQL, ACTIVAR SELLO NI ENVIAR.** La campaña `agenda_motor_2026_12_17` opta por `newsletter-v3.1` con capacidad `newsletter-v3` de 2.000. El sello de la edición devuelve null y la plantilla SQL aborta antes del primer DDL. Ed18/Ed19, operador compartido y DPAPI no se modifican.

## Selección y fuentes verificadas el 17/12/2026

| Bloque | Destino | Fuente y límites |
|---|---|---|
| Arguis, común | [EventoMotor](https://www.eventomotor.com/evento/53-reunion-invernal-arguis-2026-12-18) | [Moto Club Monrepós](https://arguis.monrepos.es/): reunión 18–20, plazo anticipado terminado, conservar información para ya inscritos; no afirmar disponibilidad. |
| Nacional | [Llanes](https://www.eventomotor.com/evento/v-papanoelada-motera-de-llanes-2026-12-19) | [Turismo Llanes](https://llanes.es/es/v-papanoelada-motera): 19/12 11 h desde Ayuntamiento. |
| Nacional | [Programa oficial FCMM](https://fcmm.net/la-san-silvestre-endurera-vuelve-a-guadalajara-para-despedir-2026/) | [FCMM, récord de equipos y acceso del público](https://fcmm.net/la-san-silvestre-endurera-bate-su-record-historico-con-225-equipos-inscritos/): pilotos no pueden inscribirse desde 15/12, se presenta solo como plan de espectadores. No existe ficha con ese título en la consulta de lectura de public.events. |
| Madrid | [Alcorcón](https://www.eventomotor.com/evento/iii-papanoelada-solidaria-alcorcon-2026-12-19) | [Organizador](https://papanoeladaalcorcon.es/): actividades 16:30, salida 18:00; sin inscripción previa. |
| Madrid | [Jarama](https://www.eventomotor.com/evento/winter-endurance-jarama-san-sebastian-reyes-2026-12-19) | [Circuito](https://www.jarama.org/competicion/winter-endurance-2): 19/12 12:00, ocho horas de carrera; público con entradas. |
| Cierre común | [Pingüinos](https://www.eventomotor.com/evento/pinguinos-2027-01-13) | [Club Turismoto](https://www.clubturismoto.com/inscripciones-2027): 40+1,10 hasta 20/12; 45+1,10 a partir de 21/12 si quedan. [Venta](https://bclever.ai/eventos/valladolid/pinguinos-2027) mostraba entradas disponibles al consultar el 17/12. Revalidar inmediatamente antes de TEST y futuro DISPATCH. |

Se excluyen Zarzadilla y llamadas a inscripciones cerradas. No se afirma acceso de no inscritos a Arguis ni disponibilidad de plazas. La FCMM confirma el acceso de espectadores a Guadalajara. El CTA externo enlaza al programa oficial sin UTM (no está dentro del alcance de `verifyLinks` de V3.1, que sigue comprobando los seis CTA propios con UTM). La revisión previa al sello debe verificar también **GET 200 del enlace externo exacto, su contenido, privacidad/aviso legal y baja sin token**. Si no es posible verificarlo, detenerse; no saltarse el control enlazando a otro sitio. El enlace anterior de la maqueta apuntaba a la noticia del récord, que no se pudo abrir directamente: se sustituyó por el programa oficial accesible.

## Gráfica

Formato habitual aprobado para Ed20: seis recreaciones editoriales originales generadas por IA (no fotografías documentales), cabecera habitual Ed19 con fecha y edición actualizadas y logo oficial intacto. Cada variante contiene cuatro imágenes de eventos: Arguis y Pingüinos comunes, dos tarjetas territoriales. No se reutiliza ninguna foto anterior ni se atribuye la escena generada a participantes reales; alt y pie identifican el carácter representativo.

| Asset | Dimensiones |
|---|---|
| 01-arguis-hero.webp | 1200×675 |
| 02-papanoelada-llanes.webp | 800×500 |
| 03-san-silvestre-endurera.webp | 800×500 |
| 04-papanoelada-alcorcon.webp | 800×500 |
| 05-winter-endurance-jarama.webp | 800×500 |
| 06-pinguinos-2027.webp | 800×500 |
| eventomotor-header.png | 1240×200, opaco |
| eventomotor-logo.png | 520×56, SHA oficial Ed19 |

Los ocho assets en review y public son byte-idénticos frente al manifiesto, cada uno <=300.000 bytes. El script `node --import tsx scripts/generate-newsletter-edition-20-draft-previews.ts` reproduce la identidad candidata y los HTML/TXT con el token ficticio, no activos. El digest incluye workflowProtocol y los dos renders. La versión anterior sin fotografías queda sustituida; no reutilizar su digest.

## Gates para la primera intervención humana V3.1

* Antes de solicitar aprobación editorial: exigir CI real (typecheck, ESLint, build, suite newsletter), cuatro renders reales desktop/móvil y revisar visualmente. Ejecutar `node docs/newsletter/ediciones/2026-12-17/qa/capture-previews.cjs` en la estación con Chrome y playwright-core; admite variables ED20_CHROME_EXE / ED20_PLAYWRIGHT_CORE. El entorno de preparación no tiene binario Chromium y no ha producido capturas reales; no sustituir por el PNG ilustrativo anterior.
* Tras aprobación explícita ligada al HEAD exacto y digest: squash, Vercel producción verificada, comprobación pública de los ocho assets por bytes/MIME/SHA y todos los enlaces; activar exclusivamente el sello local y promover las RPC candidatas de Ed20 tras revisión. No tocar el registro compartido ya instalado.
* Ejecutar una única prueba protegida Madrid a rubensanchezrobotica@gmail.com mediante `operator.ps1 -Action test -Edition 20 -Date 2026-12-17 -Approval 'TEST:agenda_motor_2026_12_17:<digest-autorizado>'`. Comprobar el alcance de la aprobación antes de activar e instalar. Detenerse ante fallo o incertidumbre, sin reintento.
* Presentar el recibo real y parar en Gmail. Ningún PREPARE, SEND ni DISPATCH de lista queda autorizado por esta PR o por una revisión de contenidos.
