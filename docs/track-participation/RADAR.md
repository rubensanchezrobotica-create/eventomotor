# Radar · adopción de participación editorial

**Estado: listo para revisión y adopción posterior a la autorización de esquema y carga.** Se mantienen los lotes de 19 candidaturas de coches y 29 de motos como evidencia de las auditorías anteriores.

## Expediente para futuros prompts

```json
{
  "event_id": "id exacto de la fila existente o ID previsto con el importador",
  "family": "car | motorcycle",
  "decision": "APPROVED | HOLD | EXCLUDED",
  "activity_type": "vocabulario del contrato editorial",
  "admission_type": "vocabulario del contrato editorial",
  "evidence_url": "https://organizador.example/convocatoria",
  "review_reason": "fecha, trazado, modalidad, vehículo admitido y limitaciones documentadas",
  "audited_on": "YYYY-MM-DD",
  "event_fingerprint": "sha256 de identidad calculado con la fila exacta",
  "raw_sha256": "sha256 del RAW43 esperado cuando la fila exista"
}
```

Antes de autorizar una carga, verificar al organizador, al circuito cuando sea posible, el rango exacto de fechas y qué se puede contratar con vehículo propio. Resolver señales de reventa, solapes y sedes ambiguas. Mantener el cruce con filas ocultas y la decisión humana por expediente. Separar precios, seguro, disponibilidad y modalidades. El expediente puede conservar HOLD con motivo verificable.

### Alta de una ficha nueva

1. Crear la ficha mediante el flujo INSERT habitual de Radar. Conservar su validación de vehículo y deduplicación. Leer el RAW43 persistido y comprobar campos, identidad, disponibilidad y unicidad.
2. Obtener autorización explícita para la decisión editorial del mismo lote. Ejecutar SQL 06 y 07 en una única transacción de escritura editorial. Verificar identidad, huella, decisión y una fila exacta por ID. Concurrencia o decisión distinta implica abortar. Una repetición de operación que ya coincide se verifica en lectura y no genera otra fila.
3. Probar la entrada desde SSR si está APPROVED. Ausencia de clasificación, HOLD, EXCLUDED o un fallo de lectura dejan la ficha fuera de la landing. La ficha general pasa por su flujo normal, aunque falle el segundo paso.
4. Si el mismo operador dispone de un procedimiento autorizado que ya ejecuta toda el alta en una única transacción PostgreSQL, combinar el INSERT exacto de evento y de decisión, verificarlos antes del COMMIT y revertir ambos en caso de discrepancia. Mantener dos transacciones con el importador REST habitual evita rehacer ese flujo. No introducir una RPC pública.

### Revisión de una ficha existente

Utilizar operación editorial independiente con autorización de ID, decisión, fuente, RAW43 y snapshot editorial actual. SQL 08 admite exclusivamente HOLD → APPROVED. SQL 10 retira una aprobación hacia HOLD o EXCLUDED. Una revisión de un excluido requiere un candidato y permiso específicos. La corrección de un dato del evento sigue su propio procedimiento. El alcance de Radar sobre `events` sigue siendo INSERT. Los scripts de revisión no escriben ningún dato en `events`.

- Si cambian las condiciones en la misma URL, guardar la nueva evidencia y suspender la aprobación con SQL 10. Aplicar una nueva revisión antes de autorizar el regreso.
- En lotes múltiples, bloquear primero los eventos por orden de ID y después las decisiones. Guardar el resultado exacto del `RETURNING`, controlar el número afectado y ejecutar rollback solo con coincidencia completa.
- Regenerar y validar las huellas en origen para cada nuevo lote. Las categorías internas y sus razones se conservan en el expediente de Ops y no se publican en las tarjetas.

**Texto para el próximo prompt Radar**

«Para la jornada autorizada, conserva el procedimiento INSERT-only de eventos. Entrega el expediente de clasificación de pista y la guarda exacta de identidad. Si el paso editorial ya está autorizado y operativo, comprueba RAW43, persiste exclusivamente la decisión editorial de este ID, valida el resultado SSR y conserva el rollback condicionado. La falta de autorización o evidencia deja la jornada fuera de las landings participativas. El registro general sigue su flujo habitual.»
