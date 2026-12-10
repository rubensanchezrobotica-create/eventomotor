# Ed19 · La Agenda Motor · 11–13 diciembre 2026

Campaña: `agenda_motor_2026_12_10`. Operación prevista para el 10/12/2026. **Borrador local. QA humana, publicación, sello, instalación y operaciones reales pendientes de sus autorizaciones.**

## Fichas y fuentes

Las siete fichas EventoMotor, portada y los dos enlaces legales devolvieron GET 200, HTML y cero redirecciones el 10/12/2026.

| Bloque | Destino de EventoMotor | Fuente editorial |
|---|---|---|
| HERO | [Retromóvil](https://www.eventomotor.com/evento/retromovil-madrid-2026-12-11) | [IFEMA: 11–13 y Pegaso Z-102](https://www.ifema.es/retromovil-madrid) |
| 02 | [Winter MotorLand](https://www.eventomotor.com/evento/winter-motorland-2026-12-12) | [MotorLand](https://www.motorlandaragon.com/es/eventos/2fast2events-organiza-winter-motorland-0) y [programa](https://2fast2events.com/motorland-2026/) |
| 03 | [Trofeo Aniversario y Puertas Abiertas](https://www.eventomotor.com/evento/trofeo-aniversario-jornada-puertas-abiertas-jerez-2026-12-12) | [Circuito de Jerez: 12–13 y causa solidaria](https://circuitodejerez.com/event/trofeo-aniversario-jornada-de-puertas-abiertas-3/) |
| 04 | [Subida al Garbí](https://www.eventomotor.com/evento/subida-al-garbi-2026-12-12) | [Organización: final nacional y autonómica](https://www.subidagarbi.com/) |
| 05 | [RallySprint RACC](https://www.eventomotor.com/evento/rallysprint-racc-circuit-de-barcelona-catalunya-2026-12-13) | [Circuit: competición solo el domingo 13 y La Marató](https://www.circuitcat.com/es/eventos/rallysprint-racc-circuit-de-barcelona-catalunya-2026/) y [RACC](https://motorsport.racc.cat/rallysprint-racc/2026/) |
| Madrid | [Sábado](https://www.eventomotor.com/evento/cross-country-comunidad-madrid-villanueva-pardillo-sabado-2026-12-12) · [Domingo](https://www.eventomotor.com/evento/cross-country-comunidad-madrid-villanueva-pardillo-domingo-2026-12-13) | [Federación Madrileña](https://fedemadrid.com/noticias/villanueva-del-pardillo-pone-el-broche-final-al-trofeo-comunidad-de-madrid-de-cross-country/) |

El slug del RallySprint termina en `2026-12-13` y la ficha enlazada desde el calendario abarca 12–13; en el boletín se distingue el domingo de competición. Cross Country es un único módulo con dos destinos, exclusivo de `region_slug=comunidad-de-madrid`. Los UTM mantienen `utm_source=la_agenda_motor`, `utm_medium=email` y la campaña exacta Ed19.

## Integración gráfica

Se han integrado exclusivamente los seis WebP del paquete aprobado `EventoMotor_Ed19_assets_fotorrealistas.zip` (SHA-256 `75f31d5f7c562ad51a0dbbbda7705dc51c78a29d8b8b998d1309060f9eb8da61`). Son recreaciones editoriales fotorrealistas generadas mediante IA, no fotografías documentales ni representaciones acreditadas de participantes reales. Cada WebP coincide con el manifiesto del ZIP. Solo se ajustaron dos nombres, sin recomprimir: `04-subida-garbi.webp` pasó a `04-subida-al-garbi.webp`, y `06-cross-country-villanueva-del-pardillo.webp` a `06-cross-country-villanueva.webp`. Header y logo se conservaron. [Manifiesto definitivo](asset-manifest.json).

| Archivo en `assets/` | Tamaño |
|---|---|
| `01-retromovil-madrid-hero.webp` | 1200×675 |
| `02-winter-motorland.webp` | 800×500 |
| `03-trofeo-aniversario-jerez.webp` | 800×500 |
| `04-subida-al-garbi.webp` | 800×500 |
| `05-rallysprint-racc.webp` | 800×500 |
| `06-cross-country-villanueva.webp` | 800×500 |
| `eventomotor-header.png` | 1240×200, opaco, tratamiento Ed18 |
| `eventomotor-logo.png` | PNG oficial, idéntico a Ed18 |

El generador local `node --import tsx scripts/generate-newsletter-edition-19-draft-previews.ts` valida formato, dimensiones, peso y diferencias binarias, y produce HTML/TXT, manifiesto, identidad candidata y plantilla SQL bloqueada. Los hashes canónicos usan el render con URLs absolutas, baja fixture y saltos LF; las previews de revisión usan imágenes locales y no son enviables. Los ocho archivos bajo `public/newsletter/2026-12-10/assets/` deben ser idénticos al manifiesto.

## Gates de producción

1. V3 parte del squash autorizado de la PR #80: `86f35f3dcc54e3f9669277227584f68faa2e2811`. No requiere modificar el almacén DPAPI.
2. Revisar ambas variantes completas. La Draft PR Ed19 incluye tanto la integración como los ocho archivos públicos; no requiere una PR de assets aparte. Antes del merge, exigir aprobación visual y autorización expresa. Tras el despliegue, comprobar los ocho GET con HTTP 200, MIME, cero redirecciones y SHA-256, además de los siete destinos CTA y enlaces legales.
3. Solo tras autorización específica activar el sello con el digest autorizado, y promover/instalar exclusivamente las RPC Ed19 generadas por V3. El guard del candidato impide una instalación accidental. Verificar firmas, permisos, identidad `newsletter-v3` y 2.000; después `status` `preview` en lectura.
4. Autorizaciones separadas: `TEST:agenda_motor_2026_12_10` (Madrid y Gmail de control); tras QA, `PREPARE:<campaignKey>:<digest>`; tras la auditoría, `SEND:<campaignKey>:<ID>:<total congelado>`. Cero reintentos ante incertidumbre.
5. La clave Resend de envío no permite `GET /usage`: usar solo agregados recientes del panel (consumos/límites diario y mensual incluidos, tasa efectiva y tráfico adicional) como `-QuotaEvidence` de V3. Pedirlos en el momento oportuno; caducidad 5 min, renovar antes de SEND. No cambiar permisos ni plan.
