do $$
declare
  guarded integer;
begin
  if not exists (select 1 from pg_temp.track_rollback) then
    raise exception 'Empty rollback batch';
  end if;
  perform e.id from public.events e join pg_temp.track_rollback s on e.id=s.event_id
    order by e.id for update of e;
  perform d.event_id from public.event_track_participation d
    join pg_temp.track_rollback s using (event_id) order by d.event_id for update of d;
  get diagnostics guarded = row_count;
  if guarded <> (select count(*) from pg_temp.track_rollback) or exists (
    select 1 from pg_temp.track_rollback s join public.event_track_participation d using (event_id)
    where to_jsonb(d) is distinct from s.after
  ) then raise exception 'Missing or modified editorial row'; end if;
end $$;

delete from public.event_track_participation d using pg_temp.track_rollback s
where d.event_id=s.event_id and to_jsonb(d)=s.after
returning d.event_id;
