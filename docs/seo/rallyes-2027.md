# Rallyes España 2027

`/rallyes-espana-2027` lee el catálogo público estricto una vez por render. El clasificador compartido de Rallyes 2026 decide disciplina y vehículo. La ruta anual exige fecha de inicio del año, fechas válidas, visibilidad, estado vigente y una URL HTTPS de organizador, federación o entidad institucional. Un `confirmed` con documentación provisional queda en revisión. `tentative` muestra «Fecha provisional». Las citas excluidas conservan su ficha individual.

Las 24 excepciones por ID proceden de SEO.2027.RALLYES.DATE_STATUS.RECONCILIATION.01. Protegen conflictos entre documentos que no se pueden reconstruir de forma fiable leyendo un único registro. El manifiesto de ese sprint y el inventario final conservan la evidencia y las alternativas de cada caso. Ninguna excepción vence por timestamp, estado o cambio de texto. Hoznayo es la única excepción de naturaleza y aparece como exhibición separada.

Para retirar una excepción, comprobar edición, fechas completas, modalidad y fuente primaria, y contrastar el resultado con la fila exacta. Cuando la corrección factual autorizada esté aplicada y verificada, eliminar exclusivamente el ID correspondiente del conjunto `rallyes2027DocumentaryHolds` y verificar su aparición y estado esperado en una Preview protegida. Los casos que sigan ambiguos conservan su excepción.

El filtro y la paginación usan GET y SSR, incluidos los resultados del archivo. Cada ItemList contiene solo las tarjetas competitivas de esa página de resultados. La portada es indexable y entra una vez en sitemap exclusivamente con `VERCEL_ENV=production`. En Preview la ruta se puede inspeccionar tras la autenticación del proyecto y se sirve con `noindex, nofollow`. En producción las variantes de consulta usan `noindex, follow` y canonical a la portada.

## Pendientes de fecha

- Sierra Morena · 23–25 de abril. [Organizador](https://www.rallysierramorena.com/noticias/c/0/i/98845213/el-rally-de-andalucia-sierra-morena-cordoba-patrimonio-de-la-humanidad-abrira-el-calendario-del-fia-erc-2027-los-dias-23-25-de)
- Princesa de Asturias · 23–25 de septiembre. [Organizador](https://www.rallyprincesa.com/)
- RallyRACC Històric · 9–10 de abril. [Cartel oficial](https://motorsport.racc.cat/catalunya-historic/2027/imagenes/info-participantes.jpg)

Para retirar la landing, revertir el squash completo. El revert elimina la ruta, sitemap y enlaces de entrada conjuntamente. La ficha de cada prueba y la identidad SEO del archivo 2026 se conservan.
