-- Bind: event_id, exact post-write editorial snapshot, previous editorial snapshot.
-- Lock the event with 06 using the expected current RAW43. One row or transaction rollback.
update public.event_track_participation d
set decision=p.decision,activity_type=p.activity_type,admission_type=p.admission_type,
    evidence_url=p.evidence_url,reviewed_at=p.reviewed_at,review_reason=p.review_reason,
    event_fingerprint=p.event_fingerprint
from jsonb_populate_record(null::public.event_track_participation,$3::jsonb) p
where d.event_id=$1 and d.event_id=p.event_id and d.family=p.family
  and d.classification_version=p.classification_version and to_jsonb(d)=$2::jsonb
returning to_jsonb(d) as restored;
