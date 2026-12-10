-- Bind $1 = event_id, $2 = prior RAW43 JSON. Run in a transaction.
select e.id, track_editorial.fingerprint_v1(e) as fingerprint
from public.events e
where e.id = $1 and to_jsonb(e) = $2::jsonb
for update of e;
