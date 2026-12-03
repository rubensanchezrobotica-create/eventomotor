# Ed18 · publicación pública posterior a la QA humana

Estado: PREPARED_NOT_EXECUTED. Esta Draft PR incluye los ocho assets en `docs/newsletter/ediciones/2026-12-03/assets/` para revisión. No incluye copias en `public/`; ni su presencia en GitHub ni una preview de Vercel prueban disponibilidad pública.

## Gate humano

Requiere aprobación expresa de las nuevas previews nacional y Madrid y de los seis WebP fotorrealistas. No publicar assets definitivos en producción antes de esa aprobación. El sello operativo, RPC y operaciones de campaña quedan fuera de esta fase.

## PR assets-only controlada

Después de la aprobación y de la autorización de publicación, usar una rama/worktree independiente desde `origin/main` actualizado, siguiendo el flujo Ed16/Ed17. Copiar exactamente los ocho archivos enumerados por `asset-manifest.json`, sin recodificarlos, desde este directorio a:

`public/newsletter/2026-12-03/assets/`

Los nombres finales serán los del manifiesto local, no los nombres candidatos del ZIP:

- `01-enduroc-les-comes-hero.webp`
- `02-feria-automovil-valencia.webp`
- `03-rallye-guia-isora.webp`
- `04-lecont-trophy-chiva.webp`
- `05-retromovil-madrid.webp`
- `06-madrid-expo-camper.webp`
- `eventomotor-header.png`
- `eventomotor-logo.png`

Antes de commit/push y merge autorizado: diff de exactamente ocho archivos, únicamente dentro de esa ruta; seis WebP y dos PNG; tamaños, dimensiones y SHA-256 idénticos al manifiesto de ocho assets. Ante un archivo ajeno o discrepancia, STOP. No añadir código, migraciones, secretos, logs ni ficheros de QA a la rama assets-only. No hacer force push ni merge automático.

## QA pública tras merge y deployment autorizado

Hacer un GET real de cada nombre del manifiesto bajo `https://www.eventomotor.com/newsletter/2026-12-03/assets/`, sin seguir redirecciones silenciosamente. Exigir 8/8 HTTP 200, cero redirecciones, `image/webp` para WebP y `image/png` para PNG. Descargar los bytes, verificar tamaño y SHA-256 contra el manifiesto y verificar la opacidad del header (1240×200, fondo canónico). Una página de firewall no cuenta como asset verificado. Cualquier error bloquea la continuación.

Solo entonces preparar los renders operativos con URLs públicas absolutas, baja personalizada y sin advertencia local, calcular su identidad definitiva y someterla a pruebas positivas/negativas y a autorización de sello. Los hashes de `render-hashes-candidate.json` son de borradores y no pueden reutilizarse como sello de producción. No usar el token sintético de preview para suscriptores reales.
