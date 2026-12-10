do $$
declare
  guarded integer;
begin
  if (select count(*) from pg_temp.track_bootstrap) <> 160 then
    raise exception 'Unexpected bootstrap size';
  end if;
  perform e.id
    from public.events e join pg_temp.track_bootstrap s on s.event_id = e.id
    order by e.id for update of e;
  get diagnostics guarded = row_count;
  if guarded <> 160 then raise exception 'Missing target event'; end if;

  if exists (
    select 1 from pg_temp.track_bootstrap s join public.events e on e.id = s.event_id
    where to_jsonb(e) is distinct from s.raw
       or encode(sha256(convert_to(to_jsonb(e)::text, 'UTF8')), 'hex') is distinct from s.raw_sha256
       or track_editorial.fingerprint_v1(e) is distinct from s.event_fingerprint
       or lower(btrim(e.vehicle_type)) is distinct from case s.family when 'car' then 'coche' else 'moto' end
  ) then raise exception 'RAW43 or eligibility drift'; end if;

  perform d.event_id
    from public.event_track_participation d join pg_temp.track_bootstrap s using (event_id)
    order by d.event_id for update of d;

  if exists (
    select 1 from public.event_track_participation d join pg_temp.track_bootstrap s using (event_id)
    where row(d.family,d.decision,d.activity_type,d.admission_type,d.evidence_url,d.review_reason,d.event_fingerprint,d.classification_version)
      is distinct from row(s.family,s.decision,s.activity_type,s.admission_type,s.evidence_url,s.review_reason,s.event_fingerprint,1::smallint)
  ) then raise exception 'Existing editorial decision differs'; end if;
end $$;

insert into public.event_track_participation
  (event_id,family,decision,activity_type,admission_type,evidence_url,reviewed_at,review_reason,event_fingerprint)
select s.event_id,s.family,s.decision,s.activity_type,s.admission_type,s.evidence_url,
       statement_timestamp(),s.review_reason,s.event_fingerprint
from pg_temp.track_bootstrap s
where not exists (select 1 from public.event_track_participation d where d.event_id = s.event_id)
order by s.event_id
returning to_jsonb(event_track_participation) as inserted;
