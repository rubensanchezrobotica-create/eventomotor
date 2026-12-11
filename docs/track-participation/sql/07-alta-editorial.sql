-- Bind: event_id, family, decision, activity_type, admission_type, HTTPS evidence, review reason.
-- Run only after 06 yielded exactly one row. There is intentionally no ON CONFLICT.
insert into public.event_track_participation
  (event_id,family,decision,activity_type,admission_type,evidence_url,reviewed_at,review_reason,event_fingerprint)
select e.id,$2,$3,$4,$5,$6,statement_timestamp(),$7,track_editorial.fingerprint_v1(e)
from public.events e
where e.id=$1 and lower(btrim(e.vehicle_type))=case $2 when 'car' then 'coche' else 'moto' end
returning to_jsonb(event_track_participation) as inserted;
