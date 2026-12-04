-- Execute after authorized migration and before turning on persistent intake.
begin transaction read only;

select n.nspname, count(*)=5 as expected_private_tables, bool_and(c.relrowsecurity) as rls_all,
  bool_and(not (has_table_privilege('anon',c.oid,'SELECT') or has_table_privilege('authenticated',c.oid,'SELECT')
    or has_table_privilege('anon',c.oid,'INSERT') or has_table_privilege('authenticated',c.oid,'INSERT')
    or has_table_privilege('anon',c.oid,'UPDATE') or has_table_privilege('authenticated',c.oid,'UPDATE')
    or has_table_privilege('anon',c.oid,'DELETE') or has_table_privilege('authenticated',c.oid,'DELETE'))) as no_user_table_access,
  not has_schema_privilege('anon',n.oid,'USAGE') and not has_schema_privilege('authenticated',n.oid,'USAGE')
    as no_user_schema_access
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='submission_mail' and c.relkind='r' group by n.oid,n.nspname;

select count(*)=11 as expected_rpcs, bool_and(not p.prosecdef) as all_invoker,
  bool_and(not has_function_privilege('anon',p.oid,'EXECUTE')
    and not has_function_privilege('authenticated',p.oid,'EXECUTE')
    and has_function_privilege('service_role',p.oid,'EXECUTE')) as service_role_only
from pg_proc p where p.pronamespace='public'::regnamespace and p.proname like 'submission\_mail\_%' escape '\';

select exists (
  select 1 from pg_index where indexrelid=to_regclass('submission_mail.jobs_publication_recipient_idx')
    and indisunique and indisvalid
) as publication_unique_by_event_recipient;

select
  (select count(*) from submission_mail.intake) as intake_count,
  (select count(*) from submission_mail.jobs) as job_count,
  (select count(*) from submission_mail.publications) as links_count,
  (select count(*) from submission_mail.attempts) as attempt_count,
  (select count(*) from submission_mail.heartbeat) as heartbeat_count;

with e as (select *, to_jsonb(events)::text as raw from public.events), s as (select *, to_jsonb(event_submissions)::text as raw from public.event_submissions)
select now() as captured_at, (select count(*) from e) as events,
(select count(*) from e where visible) as visible,
(select count(*) from e where start_date >= date '2027-01-01' and start_date < date '2028-01-01') as start_2027,
(select count(*) from e where visible and coalesce(end_date,start_date) >= (now() at time zone 'Europe/Madrid')::date) as upcoming_visible,
(select count(*) from s) as submissions,(select count(*) from s where status='imported') as imported,
(select count(*) from s where status='rejected') as rejected,(select count(*) from s where status='pending') as pending,
(select jsonb_agg(jsonb_build_object('id',id,'name',event_name,'hash',encode(sha256(convert_to(raw,'UTF8')),'hex'))) from s where status='pending') as pending_rows,
(select encode(sha256(convert_to(string_agg(raw,E'\n' order by id),'UTF8')),'hex') from e) as events_sha256,
(select encode(sha256(convert_to(string_agg(raw,E'\n' order by id),'UTF8')),'hex') from s) as submissions_sha256;
commit;
