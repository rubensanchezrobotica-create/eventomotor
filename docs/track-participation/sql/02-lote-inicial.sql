-- Run inside an explicit transaction, using the owner or a narrowly approved DBA role.
-- The runner verifies SHA-256 files first, then binds the original RAW JSON strings.
-- An exception, including any drift on replay, aborts the whole transaction.
create temporary table track_bootstrap (
  event_id text primary key,
  raw jsonb not null,
  raw_sha256 text not null,
  family text not null,
  decision text not null,
  activity_type text not null,
  admission_type text not null,
  evidence_url text not null,
  review_reason text not null,
  event_fingerprint text not null
) on commit drop;

-- Bind steps use `insert into track_bootstrap select * from jsonb_to_recordset($1::jsonb) ...`.
-- Lock and checks are defined in 03-lote-inicial-aplicar.sql.
