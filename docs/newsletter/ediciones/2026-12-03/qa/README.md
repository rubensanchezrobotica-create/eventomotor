# Ed18 · QA local previa a la aprobación humana

Las dos previews son borradores locales, no plantillas enviables. Incluyen una advertencia visible y un token sintético de baja. Los seis WebP provienen del ZIP fotorrealista aportado por el usuario, con bytes originales y SHA-256 verificados. Son recreaciones editoriales generadas mediante IA; no documentan participantes, vehículos ni escenas reales de los eventos. Header Ed18 y logotipo oficial permanecen intactos.

| Variante | Escritorio 1280 px | Móvil 390 px |
| --- | --- | --- |
| Nacional | `national-desktop.png` | `national-mobile-390.png` |
| Madrid | `madrid-desktop.png` | `madrid-mobile-390.png` |

Capturas regeneradas con Chrome headless y Playwright Core tras sustituir los seis WebP. En los cuatro casos `scrollWidth=viewportWidth` (1280 o 390), sin imágenes rotas o deformadas y con footer, baja y CTA visibles. Nacional carga 6 imágenes (header y cinco eventos); Madrid carga 7 (añade Expo Camper). El módulo «Lo próximo cerca de ti» aparece una vez en Madrid y ninguna en nacional. Las cuatro capturas se inspeccionaron visualmente: sin recortes materiales añadidos, pérdida de sujetos principales ni problemas de legibilidad detectados. La QA técnica no sustituye la aprobación humana definitiva, que permanece PENDING.

UTM heredadas de Ed17: `utm_source=la_agenda_motor`, `utm_medium=email`, `utm_campaign=agenda_motor_2026_12_03`; `utm_content` identifica cada evento. Los seis destinos EventoMotor, privacidad, aviso legal y portada devolvieron HTTP 200 sin redirección en GET el 3 de diciembre de 2026.

No se ha activado sello operativo ni ejecutado RPC, campaña, prepare o envío. Los hashes en `render-hashes-candidate.json` corresponden solo a los bytes de estas previews locales y al manifiesto local; no son los hashes finales de producción. Los TXT mantienen sus hashes anteriores porque el copy no ha cambiado; los HTML cambian por los textos alternativos de procedencia. La integridad de los nuevos bytes gráficos se vincula mediante el digest del manifiesto.

## Validación reproducible

- `node --import tsx --test lib/newsletter/edition-18-draft.test.ts`: 9/9 PASS.
- `node --conditions=react-server --import tsx --test lib/newsletter/edition-18-draft.test.ts`: 9/9 PASS.
- `npm run typecheck`: PASS.
- ESLint focal de los módulos, generadores y captura Ed18: PASS.
- `git diff --cached --check`: se comprueba antes del commit.

La prueba adicional verifica los seis hashes originales del paquete y el mapeo de nombres. Los ocho assets se verifican en conjunto por bytes, tamaños y dimensiones; el hash y la opacidad del header se comprueban por separado. Estas comprobaciones son locales, no prueban publicación pública ni compatibilidad real en Gmail/Outlook.
