-- Proposed rollback after the application has stopped reading these objects.
-- A populated editorial table requires its own approved conditional rollback first.
begin;
lock table public.event_track_participation in access exclusive mode;
do $$
begin
  if exists (select 1 from public.event_track_participation) then
    raise exception 'Editorial table is not empty';
  end if;
end $$;
drop view public.eligible_track_events;
drop table public.event_track_participation;
drop function track_editorial.fingerprint_v1(public.events);
drop schema track_editorial;
commit;
