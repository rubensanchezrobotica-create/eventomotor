-- Proposal. Rehearsed only on an isolated PostgreSQL 17.6 database.
begin;

create schema track_editorial;
revoke all on schema track_editorial from public, anon, authenticated;
grant usage on schema track_editorial to service_role;

create function track_editorial.fingerprint_v1(e public.events)
returns text
language sql
immutable
strict
set search_path = pg_catalog
as $$
  select encode(sha256(convert_to(jsonb_build_array(
    1,
    e.id,
    nullif(btrim(e.slug), ''),
    e.start_date,
    coalesce(e.end_date, e.start_date),
    lower(nullif(btrim(e.vehicle_type), '')),
    lower(nullif(btrim(e.discipline), '')),
    lower(nullif(btrim(e.championship), '')),
    lower(nullif(btrim(e.venue), '')),
    lower(nullif(btrim(e.city), '')),
    upper(nullif(btrim(e.country), '')),
    lower(nullif(btrim(coalesce(nullif(btrim(e.organizer_name), ''), e.source)), '')),
    nullif(btrim(e.source_id), ''),
    nullif(btrim(e.source_url), ''),
    nullif(btrim(e.official_url), ''),
    nullif(btrim(e.registration_url), ''),
    nullif(btrim(e.ticket_url), ''),
    nullif(btrim(e.organizer_url), '')
  )::text, 'UTF8')), 'hex');
$$;

revoke all on function track_editorial.fingerprint_v1(public.events) from public, anon, authenticated;
grant execute on function track_editorial.fingerprint_v1(public.events) to service_role;

create table public.event_track_participation (
  event_id text primary key references public.events(id) on update restrict on delete restrict,
  family text not null check (family in ('car', 'motorcycle')),
  decision text not null check (decision in ('APPROVED', 'HOLD', 'EXCLUDED')),
  activity_type text not null check (activity_type in (
    'OPEN_SESSIONS', 'OPEN_PIT_LANE', 'LEVEL_SESSIONS', 'RIDING_COURSE', 'SESSIONS_AND_COURSE',
    'DRIVING_EXPERIENCE', 'PROFESSIONAL_TEST', 'PRIVATE_ACTIVITY', 'UNKNOWN'
  )),
  admission_type text not null check (admission_type in (
    'OWN_VEHICLE', 'OWN_OR_RENTAL', 'PROVIDED_ONLY', 'REQUIREMENTS_PENDING', 'RESTRICTED'
  )),
  evidence_url text not null check (length(evidence_url) <= 2048 and evidence_url ~ '^https://[^[:space:]]+$'),
  reviewed_at timestamptz not null,
  review_reason text not null check (length(btrim(review_reason)) between 1 and 3000),
  event_fingerprint text not null check (event_fingerprint ~ '^[0-9a-f]{64}$'),
  classification_version smallint not null default 1 check (classification_version = 1),
  constraint approved_requires_participation check (
    decision <> 'APPROVED' or (
      activity_type in ('OPEN_SESSIONS', 'OPEN_PIT_LANE', 'LEVEL_SESSIONS', 'RIDING_COURSE', 'SESSIONS_AND_COURSE')
      and admission_type in ('OWN_VEHICLE', 'OWN_OR_RENTAL')
    )
  )
);

create index event_track_participation_approved_family_id
  on public.event_track_participation (family, event_id) where decision = 'APPROVED';

alter table public.event_track_participation enable row level security;
revoke all on public.event_track_participation from public, anon, authenticated, service_role;
grant select (event_id, family, decision, activity_type, admission_type, event_fingerprint, classification_version)
  on public.event_track_participation to service_role;

create view public.eligible_track_events with (security_invoker = true) as
select d.event_id, d.family, d.activity_type, d.admission_type, e.start_date,
  to_jsonb(e) - array['notes', 'confidence_score', 'verified_at', 'created_at', 'updated_at'] as event
from public.event_track_participation d
join public.events e on e.id = d.event_id
where d.decision = 'APPROVED'
  and d.classification_version = 1
  and d.event_fingerprint = track_editorial.fingerprint_v1(e)
  and e.visible is true
  and lower(btrim(e.event_status)) = 'confirmed'
  and e.data_quality not in ('cancelled', 'pending_date')
  and upper(btrim(e.country)) = 'ES'
  and coalesce(e.end_date, e.start_date) >= e.start_date
  and lower(btrim(e.vehicle_type)) = case d.family when 'car' then 'coche' else 'moto' end;

revoke all on public.eligible_track_events from public, anon, authenticated, service_role;
grant select on public.eligible_track_events to service_role;
commit;
