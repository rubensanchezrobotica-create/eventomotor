-- Approved reclassification only. Bind event_id, exact prior editorial row,
-- HOLD or EXCLUDED, new activity, admission, evidence and reason.
-- Run after 06 yielded exactly one locked event on its expected RAW43.
update public.event_track_participation d
set decision=$3,activity_type=$4,admission_type=$5,evidence_url=$6,review_reason=$7,
    reviewed_at=statement_timestamp(),event_fingerprint=track_editorial.fingerprint_v1(e)
from public.events e
where d.event_id=$1 and e.id=d.event_id and d.decision='APPROVED'
  and to_jsonb(d)=$2::jsonb and $3 in ('HOLD','EXCLUDED')
  and lower(btrim(e.vehicle_type))=case d.family when 'car' then 'coche' else 'moto' end
returning to_jsonb(d) as after;
