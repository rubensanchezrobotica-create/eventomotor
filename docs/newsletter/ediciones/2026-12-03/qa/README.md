# Ed18 · QA local y corrección de fecha editorial

Las dos previews son borradores locales, no plantillas enviables. Incluyen una advertencia visible y un token sintético de baja. Los seis WebP provienen del ZIP fotorrealista aportado por el usuario, con bytes originales y SHA-256 verificados. Son recreaciones editoriales generadas mediante IA; no documentan participantes, vehículos ni escenas reales de los eventos. Los seis WebP y el logotipo oficial permanecen intactos. Solo se ha cambiado la fecha editorial del header a «4–6 DICIEMBRE 2026».

| Variante | Escritorio 1280 px | Móvil 390 px |
| --- | --- | --- |
| Nacional | `national-desktop.png` | `national-mobile-390.png` |
| Madrid | `madrid-desktop.png` | `madrid-mobile-390.png` |

Capturas regeneradas con Chrome headless y Playwright Core tras la corrección de fecha editorial. En los cuatro casos `scrollWidth=viewportWidth` (1280 o 390), sin imágenes rotas o deformadas y con footer, baja y CTA visibles. Nacional carga 6 imágenes (header y cinco eventos); Madrid carga 7 (añade Expo Camper). El módulo «Lo próximo cerca de ti» aparece una vez en Madrid y ninguna en nacional. El usuario ha aprobado expresamente las imágenes, diseño y contenido de ambas variantes. Esta corrección no activa un sello operativo.

UTM heredadas de Ed17: `utm_source=la_agenda_motor`, `utm_medium=email`, `utm_campaign=agenda_motor_2026_12_03`; `utm_content` identifica cada evento. Los seis destinos EventoMotor, privacidad, aviso legal y portada devolvieron HTTP 200 sin redirección en GET el 3 de diciembre de 2026.

No se ha activado sello operativo ni ejecutado RPC, campaña, prepare o envío. Los hashes en `render-hashes-candidate.json` corresponden solo a los bytes de estas previews locales y al manifiesto local; no son los hashes finales de producción. Los TXT cambian únicamente la fecha editorial de apertura; los HTML cambian únicamente el texto alternativo del header. El nuevo PNG header cambia el digest del manifiesto, sin alterar los otros siete assets.

## Criterio editorial para Ed18 y futuras ediciones

La fecha visible de cabecera representa el fin de semana cubierto, no el día del envío. En Ed18: `4–6 DICIEMBRE 2026`. La fecha operativa sigue siendo `2026-12-03`, la campaña `agenda_motor_2026_12_03` y no cambian rutas, UTM ni fechas individuales de eventos. Este criterio debe heredarse al preparar futuras ediciones, sin modificar retrospectivamente las anteriores.

## Validación reproducible

- `node --import tsx --test lib/newsletter/edition-18-draft.test.ts`: 9/9 PASS.
- `node --conditions=react-server --import tsx --test lib/newsletter/edition-18-draft.test.ts`: 9/9 PASS.
- `npm run typecheck`: PASS.
- ESLint focal de los módulos, generadores y captura Ed18: PASS.
- `git diff --cached --check`: se comprueba antes del commit.

La prueba adicional verifica los seis hashes originales del paquete y el mapeo de nombres. Los ocho assets se verifican en conjunto por bytes, tamaños y dimensiones; el hash y la opacidad del header se comprueban por separado. Estas comprobaciones son locales, no prueban publicación pública ni compatibilidad real en Gmail/Outlook.
