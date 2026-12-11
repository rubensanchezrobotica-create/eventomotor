-- Run in one transaction. Bind the exact inserted rows captured by RETURNING, not the input manifest.
-- A protected later review causes complete rollback refusal.
create temporary table track_rollback (event_id text primary key, after jsonb not null) on commit drop;

-- Bind rows as in: insert into track_rollback select x->>'event_id', x from jsonb_array_elements($1::jsonb) x;
