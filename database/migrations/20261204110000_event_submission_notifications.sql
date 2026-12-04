
begin;

create schema submission_mail;
revoke all on schema submission_mail from public, anon, authenticated;
grant usage on schema submission_mail to service_role;

create table submission_mail.intake (
  fingerprint text primary key,
  event_key text not null,
  client_key text not null,
  recipient_key text not null,
  receipt_queued boolean not null,
  received_at timestamptz not null default now()
);
create index intake_received_idx on submission_mail.intake (received_at);
create index intake_client_idx on submission_mail.intake (client_key, received_at);
create index intake_recipient_idx on submission_mail.intake (recipient_key, received_at);
create index intake_event_idx on submission_mail.intake (event_key);

create table submission_mail.jobs (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.event_submissions(id) on delete cascade,
  kind text not null check (kind in ('admin_received','organizer_received','organizer_published','admin_reminder')),
  event_id text references public.events(id) on delete cascade,
  event_slug text,
  state text not null default 'queued' check (state in ('queued','processing','retry','accepted','delivered','delivery_failed','failed','attention','cancelled')),
  created_at timestamptz not null default now(),
  due_at timestamptz not null default now(),
  attempts integer not null default 0,
  last_attempt_at timestamptz,
  lease_token uuid,
  lease_until timestamptz,
  send_started boolean not null default false,
  first_send_at timestamptz,
  uncertain boolean not null default false,
  public_checks integer not null default 0,
  first_public_check_at timestamptz,
  last_public_check_at timestamptz,
  wire_payload jsonb,
  provider_id text unique,
  last_error text,
  delivery_at timestamptz,
  delivery_type text check (delivery_type in ('delivered','bounced','complained','failed','suppressed')),
  unique (submission_id, kind),
  check ((kind = 'organizer_published') = (event_id is not null and event_slug is not null))
);
create index jobs_publication_event_idx on submission_mail.jobs (event_id) where kind = 'organizer_published';
create index jobs_schedule_idx on submission_mail.jobs (due_at, created_at) where state in ('queued','retry','processing');

create table submission_mail.publications (
  submission_id uuid primary key references public.event_submissions(id) on delete cascade,
  event_id text not null references public.events(id) on delete cascade,
  job_id uuid references submission_mail.jobs(id) on delete set null
);
create index publications_job_idx on submission_mail.publications (job_id);
create index publications_event_idx on submission_mail.publications (event_id);

create table submission_mail.heartbeat (
  singleton boolean primary key check (singleton),
  last_run timestamptz not null
);

create table submission_mail.attempts (
  job_id uuid not null references submission_mail.jobs(id) on delete cascade,
  attempt integer not null,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  result text not null default 'claimed',
  primary key (job_id, attempt)
);
create index attempts_started_idx on submission_mail.attempts (started_at);

alter table submission_mail.intake enable row level security;
alter table submission_mail.jobs enable row level security;
alter table submission_mail.attempts enable row level security;
alter table submission_mail.publications enable row level security;
alter table submission_mail.heartbeat enable row level security;
revoke all on all tables in schema submission_mail from public, anon, authenticated;
grant select,insert,delete on submission_mail.intake to service_role;
grant select,insert,update on submission_mail.jobs,submission_mail.heartbeat to service_role;
grant select,insert,update,delete on submission_mail.attempts to service_role;
grant select,insert on submission_mail.publications to service_role;

create function public.submission_mail_receive(
  p_submission jsonb,p_fingerprint text,p_event_key text,p_client_key text,p_recipient_key text,p_recipient_limit integer
)
returns jsonb language plpgsql set search_path = '' as $$
declare
  input public.event_submissions;
  new_id uuid;
  receipt boolean;
begin
  if p_fingerprint !~ '^[a-f0-9]{64}$' or p_client_key !~ '^[a-f0-9]{64}$'
    or p_recipient_key !~ '^[a-f0-9]{64}$' or p_event_key !~ '^[a-f0-9]{64}$'
    or p_fingerprint is null or p_client_key is null or p_recipient_key is null or p_event_key is null
    or p_recipient_limit is null or p_recipient_limit not between 2 and 8 then
    raise exception 'invalid intake keys';
  end if;
  -- Ordering of duplicate detection and quota reservations is atomic across instances.
  perform pg_catalog.pg_advisory_xact_lock(924301, 1);
  delete from submission_mail.intake where received_at < now() - interval '24 hours';
  if exists (select 1 from submission_mail.intake where fingerprint = p_fingerprint) then
    return jsonb_build_object('result','duplicate');
  end if;
  if (select count(*) from submission_mail.intake where received_at >= now() - interval '1 hour') >= 25
    or (select count(*) from submission_mail.intake where client_key = p_client_key and received_at >= now() - interval '1 hour') >= 5
    or (select count(*) from submission_mail.intake where recipient_key = p_recipient_key) >= p_recipient_limit then
    return jsonb_build_object('result','limited');
  end if;
  input := jsonb_populate_record(null::public.event_submissions, p_submission);
  if input.contact_email is null or length(input.contact_email) > 220
    or input.contact_email !~ '^[a-zA-Z0-9.!#$%&''*+/=?^_{}|~-]+@[a-zA-Z0-9-]+(\.[a-zA-Z0-9-]+)+$'
    or input.event_name is null or trim(input.event_name) = '' then
    raise exception 'invalid submission';
  end if;
  insert into public.event_submissions (
    event_name,start_date,end_date,city,province,venue,discipline,vehicle_type,source_url,ticket_url,
    description,organizer_name,contact_email,contact_phone,poster_url
  ) values (
    input.event_name,input.start_date,input.end_date,input.city,input.province,input.venue,input.discipline,input.vehicle_type,
    input.source_url,input.ticket_url,input.description,input.organizer_name,input.contact_email,input.contact_phone,input.poster_url
  ) returning id into new_id;
  -- Admit corrections for review. Avoid recurring acknowledgements for the same event or
  -- more than two acuses to any one address in a day, independent of the intake quota.
  receipt := not exists (select 1 from submission_mail.intake where event_key=p_event_key and receipt_queued)
    and (select count(*) from submission_mail.intake where recipient_key=p_recipient_key and receipt_queued)<2;
  insert into submission_mail.intake (fingerprint,event_key,client_key,recipient_key,receipt_queued)
    values (p_fingerprint,p_event_key,p_client_key,p_recipient_key,receipt);
  insert into submission_mail.jobs (submission_id,kind) values (new_id,'admin_received');
  if receipt then
    insert into submission_mail.jobs (submission_id,kind) values (new_id,'organizer_received');
  end if;
  return jsonb_build_object('result','created','id',new_id);
end;
$$;

-- Admin supplies a validated draft. Ops supplies only a verified existing event ID.
create function public.submission_mail_reconcile(p_submission_id uuid, p_event_id text, p_draft jsonb default null)
returns jsonb language plpgsql set search_path = '' as $$
declare
  submission public.event_submissions;
  event_row public.events;
  linked_id text;
  publication_job uuid;
begin
  select * into submission from public.event_submissions where id = p_submission_id for update;
  if not found or submission.status in ('rejected','spam') then raise exception 'invalid submission state'; end if;
  select event_id into linked_id from submission_mail.publications where submission_id=p_submission_id;
  if found then
    if linked_id is distinct from p_event_id or submission.status <> 'imported' then raise exception 'publication already linked'; end if;
    select * into strict event_row from public.events where id=p_event_id and visible;
    return to_jsonb(event_row);
  end if;
  if submission.status not in ('pending','reviewed') then raise exception 'submission not eligible for reconciliation'; end if;
  if p_draft is not null then
    event_row := jsonb_populate_record(null::public.events, p_draft);
    if event_row.id is distinct from p_event_id or event_row.visible is distinct from true then raise exception 'invalid draft'; end if;
    insert into public.events (
      id,slug,title,championship,discipline,start_date,end_date,venue,city,province,region,country,level,source,source_url,
      official_url,ticket_url,registration_url,image_url,image_source_url,event_status,short_description,long_description,
      schedule_text,organizer_name,organizer_url,source_type,tags,vehicle_type,featured,visible,import_method,data_quality,notes,updated_at
    ) select
      id,slug,title,championship,discipline,start_date,end_date,venue,city,province,region,country,level,source,source_url,
      official_url,ticket_url,registration_url,image_url,image_source_url,event_status,short_description,long_description,
      schedule_text,organizer_name,organizer_url,source_type,tags,vehicle_type,featured,visible,import_method,data_quality,notes,updated_at
    from jsonb_populate_record(null::public.events, p_draft) returning * into event_row;
  else
    -- Lock the event so two submissions for it share the same recipient's logical job.
    select * into strict event_row from public.events where id=p_event_id for no key update;
  end if;
  if event_row.visible is distinct from true or coalesce(event_row.slug,'') !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
    or coalesce(event_row.event_status,'') in ('cancelled','postponed') then raise exception 'event not published'; end if;
  update public.event_submissions set status='imported' where id=p_submission_id;
  select j.id into publication_job from submission_mail.jobs j
    join public.event_submissions original on original.id=j.submission_id
    where j.event_id=event_row.id and j.kind='organizer_published'
      and lower(trim(original.contact_email))=lower(trim(submission.contact_email))
    order by j.created_at,j.id limit 1;
  if not found then
    insert into submission_mail.jobs (submission_id,kind,event_id,event_slug)
      values (p_submission_id,'organizer_published',event_row.id,event_row.slug) returning id into publication_job;
  end if;
  insert into submission_mail.publications (submission_id,event_id,job_id)
    values (p_submission_id,event_row.id,publication_job);
  update submission_mail.jobs set state='queued',due_at=now(),last_error=null
    where id=publication_job and state='cancelled' and attempts=0;
  return to_jsonb(event_row);
end;
$$;

create function submission_mail.is_eligible(j submission_mail.jobs)
returns boolean language sql stable set search_path = '' as $$
  select case when j.kind='organizer_published' then exists (
    select 1 from submission_mail.publications p join public.event_submissions s on s.id=p.submission_id
    join public.events e on e.id=p.event_id
    where p.job_id=j.id and s.status='imported' and e.slug=j.event_slug and e.visible
      and coalesce(e.event_status,'') not in ('cancelled','postponed')
  ) else exists (
    select 1 from public.event_submissions s where s.id=j.submission_id
    and s.status not in ('rejected','spam')
    and (j.kind <> 'admin_reminder' or s.status='pending')
  ) end;
$$;

create function public.submission_mail_claim(
  p_submission_id uuid default null,p_canary_contact text default null,p_reminders boolean default false
)
returns jsonb language plpgsql set search_path = '' as $$
declare
  j submission_mail.jobs;
  input public.event_submissions;
  e public.events;
begin
  if p_canary_contact is not null and p_submission_id is null then raise exception 'missing canary submission'; end if;
  if not pg_catalog.pg_try_advisory_xact_lock(924301, 2) then return null; end if;
  -- A lost worker is ambiguous if its payload was prepared. Reuse its idempotency key.
  update submission_mail.attempts a set result='lease_expired',finished_at=now()
    from submission_mail.jobs m where m.id=a.job_id and m.attempts=a.attempt and m.state='processing' and m.send_started
      and m.lease_until<=now() and a.finished_at is null;
  update submission_mail.jobs set state='retry', lease_token=null,lease_until=null,
    uncertain=(uncertain or send_started),send_started=false,last_error='lease_expired'
    where state='processing' and lease_until<=now();
  update submission_mail.jobs m set state='cancelled',last_error='ineligible',wire_payload=null
    where m.state in ('queued','retry') and not submission_mail.is_eligible(m);
  update submission_mail.jobs set state='attention',last_error='attempt_limit',wire_payload=null
    where state in ('queued','retry') and (attempts>=5 or first_send_at<=now()-interval '23 hours');

  if exists (select 1 from submission_mail.jobs where state='processing' and lease_until>now()) then return null; end if;

  select m.* into j from submission_mail.jobs m
    where m.state in ('queued','retry') and m.due_at<=now()
      and (p_submission_id is null or m.submission_id=p_submission_id or exists (
        select 1 from submission_mail.publications p where p.job_id=m.id and p.submission_id=p_submission_id
      ))
      and (m.kind<>'admin_reminder' or p_reminders)
      and (p_canary_contact is null or (m.kind in ('admin_received','organizer_received') and exists (
        select 1 from public.event_submissions s where s.id=m.submission_id and lower(trim(s.contact_email))=p_canary_contact
      )))
    order by m.due_at, case when m.kind='admin_received' then 0 else 1 end, m.created_at, m.id
    limit 1 for update skip locked;
  if not found then return null; end if;
  update submission_mail.jobs set state='processing',send_started=false,
    lease_token=gen_random_uuid(),lease_until=now()+interval '90 seconds' where id=j.id returning * into j;
  select * into strict input from public.event_submissions where id=j.submission_id;
  select * into e from public.events where id=j.event_id;
  return jsonb_build_object(
    'id',j.id,'kind',j.kind,'attempts',j.attempts,'lease',j.lease_token,'submission_id',j.submission_id,
    'contact_email',input.contact_email,'name',input.event_name,'starts',input.start_date,'ends',input.end_date,
    'city',input.city,'province',input.province,'venue',input.venue,'discipline',input.discipline,
    'organizer',input.organizer_name,'source',input.source_url,'poster',input.poster_url,
    'event_slug',j.event_slug,'event_title',e.title,'event_start',e.start_date,'event_end',e.end_date,
    'event_city',e.city,'event_province',e.province
  );
end;
$$;

create function public.submission_mail_defer(p_id uuid,p_lease uuid,p_reason text)
returns boolean language plpgsql set search_path = '' as $$
begin
  if p_reason is null or p_reason not in ('public_page_pending','invalid_message') then
    raise exception 'invalid suspension reason';
  end if;
  update submission_mail.jobs set
    state=case when p_reason='invalid_message' or first_public_check_at<=now()-interval '24 hours'
      then 'attention' else 'retry' end,
    due_at=now()+interval '5 minutes',lease_token=null,lease_until=null,
    public_checks=public_checks+case when p_reason='public_page_pending' then 1 else 0 end,
    first_public_check_at=case when p_reason='public_page_pending' then coalesce(first_public_check_at,now()) else first_public_check_at end,
    last_public_check_at=case when p_reason='public_page_pending' then now() else last_public_check_at end,
    last_error=p_reason,
    wire_payload=case when p_reason='invalid_message' or first_public_check_at<=now()-interval '24 hours'
      then null else wire_payload end
  where id=p_id and lease_token=p_lease and state='processing' and lease_until>now() and not send_started
    and (p_reason<>'public_page_pending' or kind='organizer_published');
  return found;
end;
$$;

create function public.submission_mail_prepare(p_id uuid,p_lease uuid,p_payload jsonb,p_canary_contact text default null)
returns jsonb language plpgsql set search_path = '' as $$
declare
  j submission_mail.jobs;
begin
  select * into j from submission_mail.jobs
    where id=p_id and lease_token=p_lease and state='processing' and lease_until>now() and not send_started for update;
  if not found then return null; end if;
  if not submission_mail.is_eligible(j) then
    update submission_mail.jobs set state='cancelled',lease_token=null,lease_until=null,last_error='ineligible',wire_payload=null where id=j.id;
    return null;
  end if;
  if j.first_send_at<=now()-interval '23 hours' then
    update submission_mail.jobs set state='attention',lease_token=null,lease_until=null,last_error='attempt_limit',wire_payload=null
      where id=j.id;
    return null;
  end if;
  if p_canary_contact is not null and (
    coalesce(j.wire_payload,p_payload)->'to' is distinct from jsonb_build_array(p_canary_contact)
    or not exists (select 1 from public.event_submissions where id=j.submission_id and lower(trim(contact_email))=p_canary_contact)
  ) then
    update submission_mail.jobs set state='retry',lease_token=null,lease_until=null,due_at=now()+interval '1 minute'
      where id=j.id;
    return null;
  end if;
  if (select count(*) from submission_mail.attempts where started_at>=now()-interval '1 minute')>=4
    or (select count(*) from submission_mail.attempts where started_at>=now()-interval '24 hours')>=80 then
    update submission_mail.jobs set state='retry',lease_token=null,lease_until=null,due_at=now()+interval '1 minute'
      where id=j.id;
    return null;
  end if;
  update submission_mail.jobs
    set wire_payload=coalesce(wire_payload,p_payload),first_send_at=coalesce(first_send_at,now()),
      send_started=true,attempts=attempts+1,last_attempt_at=now()
    where id=j.id returning * into j;
  insert into submission_mail.attempts(job_id,attempt) values (j.id,j.attempts);
  return j.wire_payload;
end;
$$;

create function public.submission_mail_finish(p_id uuid,p_lease uuid,p_result text,p_error text,p_provider_id text,p_delay_seconds integer)
returns boolean language plpgsql set search_path = '' as $$
declare
  j submission_mail.jobs;
  next_state text;
begin
  select * into j from submission_mail.jobs where id=p_id and lease_token=p_lease and state='processing'
    and lease_until>now() and send_started for update;
  if not found then return false; end if;
  if p_result not in ('accepted','permanent','retry','uncertain') or p_result is null then raise exception 'invalid result'; end if;
  if p_result='accepted' and coalesce(p_provider_id,'') !~ '^[a-fA-F0-9-]{36}$' then raise exception 'invalid provider id'; end if;
  j.uncertain := j.uncertain or p_result='uncertain';
  next_state := case
    when p_result='accepted' then 'accepted'
    when (j.attempts>=5 or p_result='permanent') and j.uncertain then 'attention'
    when j.attempts>=5 or p_result='permanent' then 'failed'
    else 'retry'
  end;
  update submission_mail.jobs set state=next_state,uncertain=j.uncertain,
    provider_id=case when p_result='accepted' then p_provider_id end,
    due_at=now()+pg_catalog.make_interval(secs=>greatest(15,least(coalesce(p_delay_seconds,30),86400))),
    lease_token=null,lease_until=null,send_started=false,
    wire_payload=case when next_state in ('accepted','attention') or j.attempts>=5 then null else wire_payload end,
    last_error=case when p_error ~ '^[a-z0-9_]{1,48}$' and p_result<>'accepted' then p_error end
  where id=j.id;
  update submission_mail.attempts set result=coalesce(case when p_error ~ '^[a-z0-9_]{1,48}$' then p_error end,p_result),
    finished_at=now() where job_id=j.id and attempt=j.attempts;
  return true;
end;
$$;

create function public.submission_mail_retry(p_id uuid,p_submission_id uuid)
returns boolean language plpgsql set search_path = '' as $$
begin
  update submission_mail.jobs j set state='queued',due_at=now(),first_public_check_at=null
    where j.id=p_id and j.submission_id=p_submission_id and not j.uncertain and j.attempts<5
      and (j.state='failed' or (j.state='attention' and j.last_error='public_page_pending' and j.first_send_at is null))
      and (j.first_send_at is null or j.first_send_at>now()-interval '23 hours') and submission_mail.is_eligible(j);
  return found;
end;
$$;

create function submission_mail.delivery_priority(p_type text)
returns integer language sql immutable set search_path = '' as $$
  select case p_type when 'complained' then 5 when 'bounced' then 4 when 'suppressed' then 3
    when 'failed' then 2 when 'delivered' then 1 else 0 end;
$$;

create function public.submission_mail_delivery(p_provider_id text,p_type text,p_occurred_at timestamptz)
returns boolean language plpgsql set search_path = '' as $$
begin
  if p_type not in ('delivered','bounced','complained','failed','suppressed') or p_type is null or p_occurred_at is null then
    raise exception 'invalid delivery status';
  end if;
  update submission_mail.jobs set
    state=case when p_type='delivered' then 'delivered' else 'delivery_failed' end,
    last_error=case when p_type<>'delivered' then p_type end,delivery_at=p_occurred_at,delivery_type=p_type
  where provider_id=p_provider_id and (
    delivery_at is null
    or (p_type in ('complained','bounced','suppressed')
      and submission_mail.delivery_priority(p_type)>submission_mail.delivery_priority(delivery_type))
    or ((delivery_type not in ('complained','bounced','suppressed') or delivery_type=p_type) and (
      p_occurred_at>delivery_at or (p_occurred_at=delivery_at
        and submission_mail.delivery_priority(p_type)>submission_mail.delivery_priority(delivery_type))
    ))
  );
  return exists(select 1 from submission_mail.jobs where provider_id=p_provider_id);
end;
$$;

-- 24 elapsed hours on weekdays in Europe/Madrid. The one-year operational limit excludes stale archives.
create function submission_mail.is_overdue(p_created_at timestamptz)
returns boolean language sql stable set search_path = '' as $$
  select p_created_at <= now()-interval '24 hours' and (
    select coalesce(sum(least(now(), (d::date+1)::timestamp at time zone 'Europe/Madrid') -
      greatest(p_created_at, d::date::timestamp at time zone 'Europe/Madrid')),interval '0') >= interval '24 hours'
    from pg_catalog.generate_series(
      greatest((p_created_at at time zone 'Europe/Madrid')::date,(now() at time zone 'Europe/Madrid')::date-7)::timestamp,
      (now() at time zone 'Europe/Madrid')::date::timestamp,
      interval '1 day'
    ) d
    where extract(isodow from d) between 1 and 5
  );
$$;

create function public.submission_mail_remind()
returns void language sql set search_path = '' as $$
  insert into submission_mail.jobs (submission_id,kind)
    select s.id,'admin_reminder' from public.event_submissions s
      where s.status='pending' and s.created_at>now()-interval '1 year' and submission_mail.is_overdue(s.created_at)
        and exists(select 1 from submission_mail.jobs j where j.submission_id=s.id and j.kind='admin_received')
        and not exists(select 1 from submission_mail.jobs j where j.submission_id=s.id and j.kind='admin_reminder')
      order by s.created_at limit 5
    on conflict (submission_id,kind) do nothing;
$$;

create function public.submission_mail_maintain()
returns void language sql set search_path = '' as $$
  insert into submission_mail.heartbeat(singleton,last_run) values (true,now())
    on conflict (singleton) do update set last_run=excluded.last_run;
  delete from submission_mail.intake where received_at<now()-interval '24 hours';
  update submission_mail.jobs set wire_payload=null
    where wire_payload is not null and first_send_at<=now()-interval '23 hours';
  delete from submission_mail.attempts where finished_at<now()-interval '90 days';
$$;

create function public.submission_mail_dashboard()
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'jobs', coalesce((select jsonb_agg(jsonb_build_object(
      'id',j.id,'submission_id',coalesce(p.submission_id,j.submission_id),'kind',j.kind,'state',j.state,
      'attempts',j.attempts,'last_attempt_at',j.last_attempt_at,'last_error',j.last_error,
      'public_checks',j.public_checks,'last_public_check_at',j.last_public_check_at,
      'can_retry',(p.submission_id is null or p.submission_id=j.submission_id)
        and (state='failed' or (state='attention' and last_error='public_page_pending' and first_send_at is null))
        and not uncertain and attempts<5
        and (first_send_at is null or first_send_at>now()-interval '23 hours')
        and submission_mail.is_eligible(j)
    ) order by j.created_at) from submission_mail.jobs j left join submission_mail.publications p on p.job_id=j.id), '[]'::jsonb),
    'lastScheduledRun', (select last_run from submission_mail.heartbeat where singleton),
    'overdue', coalesce((select jsonb_agg(id) from public.event_submissions
      where status='pending' and submission_mail.is_overdue(created_at)), '[]'::jsonb)
  );
$$;

revoke execute on all functions in schema submission_mail from public, anon, authenticated;
grant execute on all functions in schema submission_mail to service_role;

revoke execute on function
  public.submission_mail_receive(jsonb,text,text,text,text,integer),
  public.submission_mail_reconcile(uuid,text,jsonb),
  public.submission_mail_claim(uuid,text,boolean),
  public.submission_mail_defer(uuid,uuid,text),
  public.submission_mail_prepare(uuid,uuid,jsonb,text),
  public.submission_mail_finish(uuid,uuid,text,text,text,integer),
  public.submission_mail_retry(uuid,uuid),
  public.submission_mail_delivery(text,text,timestamptz),
  public.submission_mail_remind(),
  public.submission_mail_maintain(),
  public.submission_mail_dashboard()
from public, anon, authenticated;
grant execute on function
  public.submission_mail_receive(jsonb,text,text,text,text,integer),
  public.submission_mail_reconcile(uuid,text,jsonb),
  public.submission_mail_claim(uuid,text,boolean),
  public.submission_mail_defer(uuid,uuid,text),
  public.submission_mail_prepare(uuid,uuid,jsonb,text),
  public.submission_mail_finish(uuid,uuid,text,text,text,integer),
  public.submission_mail_retry(uuid,uuid),
  public.submission_mail_delivery(text,text,timestamptz),
  public.submission_mail_remind(),
  public.submission_mail_maintain(),
  public.submission_mail_dashboard()
to service_role;

commit;
