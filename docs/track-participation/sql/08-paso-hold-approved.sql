-- Bind: event_id, exact previous editorial snapshot, new activity, admission, evidence and reason.
-- One separately approved transition, after locking and comparing RAW43 with 06.
update public.event_track_participation d
set decision='APPROVED',activity_type=$3,admission_type=$4,evidence_url=$5,
    review_reason=$6,reviewed_at=statement_timestamp(),event_fingerprint=track_editorial.fingerprint_v1(e)
from public.events e
where d.event_id=$1 and e.id=d.event_id and d.decision='HOLD'
  and to_jsonb(d)=$2::jsonb
  and lower(btrim(e.vehicle_type))=case d.family when 'car' then 'coche' else 'moto' end
returning to_jsonb(d) as after;
