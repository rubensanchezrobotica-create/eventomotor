-- Execute with a read-only transaction. Compare the inventory row before and after the migration.
begin transaction read only;

select current_setting('server_version') as postgres_version,
  to_regnamespace('submission_mail') is null as queue_schema_absent,
  not exists (select 1 from pg_proc where pronamespace='public'::regnamespace and proname like 'submission\_mail\_%' escape '\') as queue_rpcs_absent,
  (select count(*)=43 from information_schema.columns where table_schema='public' and table_name='events') as events_raw43,
  (select count(*)=19 from information_schema.columns where table_schema='public' and table_name='event_submissions') as submissions_raw19,
  (select bool_and(relrowsecurity) from pg_class where oid in ('public.events'::regclass,'public.event_submissions'::regclass)) as source_rls_enabled,
  (select rolbypassrls from pg_roles where rolname='service_role') as service_role_bypasses_rls,
  has_table_privilege('service_role','public.events','SELECT') and has_table_privilege('service_role','public.events','INSERT')
    and has_table_privilege('service_role','public.event_submissions','SELECT') and has_table_privilege('service_role','public.event_submissions','INSERT')
    and has_table_privilege('service_role','public.event_submissions','UPDATE') as service_role_source_access;

select table_name,column_name,data_type,is_nullable,column_default
from information_schema.columns where table_schema='public' and table_name in ('events','event_submissions')
order by table_name,ordinal_position;
select conrelid::regclass as relation, conname,pg_get_constraintdef(oid) as constraint_definition
from pg_constraint where conrelid in ('public.events'::regclass,'public.event_submissions'::regclass)
order by conrelid::regclass::text,conname;
select tgrelid::regclass as relation, tgname, pg_get_triggerdef(oid) as trigger_definition
from pg_trigger where not tgisinternal and tgrelid in ('public.events'::regclass,'public.event_submissions'::regclass)
order by tgname;
select extname,extversion from pg_extension where extname in ('pg_cron','pg_net');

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
