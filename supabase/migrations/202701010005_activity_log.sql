-- The activity log (Ghulam, 1 Jan 2027: "proper logs of the entire dashboard
-- down to the very details, and only I can see the logs ... easier for me to
-- understand"). Every change to the dashboard's tables is written here by the
-- database itself, so nothing depends on each screen remembering to log it.
-- Sign-ins and the opening of sensitive things (CVs, attachments, copied
-- keys) come in too. Only the people in private.log_readers can read it.

create table if not exists private.log_readers (
  profile_id uuid primary key references public.app_profiles (id) on delete cascade
);
insert into private.log_readers (profile_id)
values ('55bc86b6-6a7e-4a42-9b33-e7bd7e37f8e4')
on conflict do nothing;

create table if not exists private.activity_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor_id uuid,
  -- Who did it, in words, when there is no account behind it (the careers
  -- page, a candidate's own link, the system).
  actor_label text not null default '',
  -- added, changed, removed, signed_in, opened, emailed, or an older
  -- audit action such as credential.secret_copied.
  action text not null,
  area text not null default '',
  entity_table text not null default '',
  entity_id text not null default '',
  label text not null default '',
  -- {field: [before, after]}; values of secrets are never kept.
  changes jsonb not null default '{}'::jsonb,
  details jsonb not null default '{}'::jsonb
);
create index if not exists activity_log_at_idx on private.activity_log (id desc);
create index if not exists activity_log_actor_idx on private.activity_log (actor_id, id desc);
create index if not exists activity_log_area_idx on private.activity_log (area, id desc);
revoke all on private.activity_log from public, anon, authenticated;
revoke all on private.log_readers from public, anon, authenticated;

-- Who is acting: the signed-in person, or the person the server says it is
-- acting for (header x-gd-actor, trusted only on the server's own key).
create or replace function private.log_actor()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  given text;
begin
  if auth.uid() is not null then
    return auth.uid();
  end if;
  begin
    if coalesce(current_setting('request.jwt.claims', true)::json ->> 'role', '') = 'service_role' then
      given := current_setting('request.headers', true)::json ->> 'x-gd-actor';
    end if;
  exception when others then
    given := null;
  end;
  if given ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return given::uuid;
  end if;
  return null;
end;
$$;

create or replace function private.log_area(tbl text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when tbl like 'app_hiring%' or tbl in ('calendar_logins', 'hiring_mailbox') then 'Hiring'
    when tbl like 'app_work%' then 'Tasks'
    when tbl like 'app_sales%' then 'Sales'
    when tbl like 'app_client%' then 'Clients'
    when tbl like 'app_contract%' then 'Contracts'
    when tbl in ('app_invoices', 'app_money', 'app_money_settings', 'app_project_financials') then 'Finances'
    when tbl like 'app_project%' or tbl like 'app_env%' or tbl like 'app_credential%' then 'Projects'
    when tbl in ('app_profiles', 'app_employment_private', 'app_documents', 'app_attendance',
                 'app_people_settings', 'app_weekly_reports') then 'Team'
    when tbl like 'app_channel%' or tbl in ('app_team_messages', 'app_chat_removed') then 'Chat'
    when tbl like 'app_announcement%' then 'Announcements'
    when tbl like 'app_milestone%' or tbl like 'app_week%' or tbl like 'app_plan%' then 'Planning'
    when tbl like 'app_booking%' or tbl = 'app_meetings' then 'Bookings'
    when tbl like 'app_portfolio%' or tbl = 'cms_pages' then 'Website'
    when tbl like 'app_company%' then 'Company'
    when tbl like 'app_confidential%' then 'Confidential'
    when tbl = 'app_rule_book' then 'Rule book'
    when tbl = 'app_private_notes' then 'Notes'
    else 'Other'
  end;
$$;

-- A row's name, for the sentence.
create or replace function private.log_label(tbl text, j jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
  select left(coalesce(
    case when tbl = 'app_work_tasks' and j ? 'number'
      then 'T-' || (j ->> 'number') || coalesce(' ' || nullif(j ->> 'title', ''), '') end,
    nullif(j ->> 'title', ''), nullif(j ->> 'name', ''), nullif(j ->> 'full_name', ''),
    nullif(j ->> 'subject', ''), nullif(j ->> 'label', ''), nullif(j ->> 'company', ''),
    nullif(j ->> 'file_name', ''), nullif(j ->> 'original_name', ''), nullif(j ->> 'filename', ''),
    nullif(j ->> 'cv_name', ''), nullif(j ->> 'email', ''), nullif(j ->> 'slug', ''),
    nullif(j ->> 'key', ''), nullif(j ->> 'day', ''), nullif(j ->> 'week', ''), ''
  ), 200);
$$;

-- Fields that change on their own (timestamps, counters, positions) and say
-- nothing about what someone did.
create or replace function private.log_skip(col text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select col in (
    'updated_at', 'created_at', 'notified_at', 'reminded_at', 'pushed_at', 'read_at',
    'history_id', 'position', 'sort_order', 'sort_index', 'rank', 'order_index',
    'search', 'fts', 'tsv', 'search_text', 'embedding', 'ip_hash', 'user_agent',
    'google_event_id', 'meet_url', 'booked_at', 'cancelled_at'
  )
  or col like 'last\_%' or col like '%\_seen_at' or col like '%\_synced_at';
$$;

-- Values never kept: secrets anywhere, and the words of private chats and
-- personal notes (the log says they changed, not what they say).
create or replace function private.log_masked(tbl text, col text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select col in ('ciphertext', 'nonce', 'auth_tag', 'key_version', 'token', 'secret',
                 'password', 'password_hash', 'refresh_token', 'api_key', 'vault_id')
    or col like '%secret%' or col like '%password%' or col like '%token%'
    or col like '%cipher%' or col like '%vault%'
    or (tbl in ('app_team_messages', 'app_channel_messages', 'app_private_notes', 'app_chat_removed')
        and col in ('body', 'text', 'content', 'message', 'note', 'notes'));
$$;

-- Keeps a value small enough to read.
create or replace function private.log_short(v jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select case
    when v is null then 'null'::jsonb
    when jsonb_typeof(v) = 'string' and length(v #>> '{}') > 280
      then to_jsonb(left(v #>> '{}', 280) || '...')
    when jsonb_typeof(v) in ('object', 'array') and length(v::text) > 600
      then to_jsonb('(a long list)'::text)
    else v
  end;
$$;

-- {field: [before, after]} for what changed between two versions of a row.
-- A missing side (added or removed rows) is null.
create or replace function private.log_diff(tbl text, was_in jsonb, now_in jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  with sides as (
    select
      case when jsonb_typeof(was_in) = 'object' then was_in end as was,
      case when jsonb_typeof(now_in) = 'object' then now_in end as now_
  )
  select coalesce(jsonb_object_agg(
    k,
    case when private.log_masked(tbl, k)
      then jsonb_build_array(
        case when was ? k and was -> k <> 'null'::jsonb then '(hidden)' end,
        case when now_ ? k and now_ -> k <> 'null'::jsonb then '(hidden)' end)
      else jsonb_build_array(private.log_short(was -> k), private.log_short(now_ -> k))
    end
  ), '{}'::jsonb)
  from sides, (
    select distinct k from sides, lateral (
      select jsonb_object_keys(coalesce(sides.was, '{}'::jsonb)) k
      union select jsonb_object_keys(coalesce(sides.now_, '{}'::jsonb))
    ) keys
  ) cols
  where not private.log_skip(k)
    and k <> 'id'
    and (was -> k) is distinct from (now_ -> k)
    and not (coalesce(was -> k, 'null'::jsonb) in ('null'::jsonb, '""'::jsonb)
             and coalesce(now_ -> k, 'null'::jsonb) in ('null'::jsonb, '""'::jsonb));
$$;

create or replace function private.log_key_cols(rel oid)
returns text[]
language sql
stable
set search_path = ''
as $$
  select coalesce(array_agg(a.attname::text order by a.attnum), array['id'])
  from pg_index i
  join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any(i.indkey)
  where i.indrelid = rel and i.indisprimary;
$$;

create or replace function private.log_key(j jsonb, cols text[])
returns text
language sql
immutable
set search_path = ''
as $$
  select string_agg(coalesce(j ->> c, ''), '|' order by ord)
  from unnest(cols) with ordinality as u(c, ord);
$$;

create or replace function private.log_name(person uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select nullif(p.full_name, '') from public.app_profiles p where p.id = person),
    (select coalesce(nullif(c.full_name, ''), c.email) from public.app_client_users c where c.id = person),
    '');
$$;

-- Tables whose changes are logged even with no person behind them.
create or replace function private.log_without_person(tbl text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select tbl in ('app_hiring_applications', 'app_hiring_bookings', 'calendar_logins',
                 'hiring_mailbox', 'app_hiring_mail');
$$;

-- Who it was when no account acted, from the row itself.
create or replace function private.log_fallback(tbl text, op text, was jsonb, now_ jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select case
    when tbl = 'app_hiring_applications' and op = 'INSERT'
      then jsonb_build_object('label', 'Careers page')
    when tbl = 'app_hiring_applications'
      then jsonb_build_object('label', 'The applicant, applying again')
    when tbl = 'app_hiring_bookings' and op = 'INSERT'
      then jsonb_build_object('id', now_ ->> 'created_by')
    when tbl = 'app_hiring_bookings' and now_ ->> 'status' = 'booked'
      then jsonb_build_object('label', 'The candidate')
    when tbl = 'app_hiring_bookings' and now_ ->> 'cancelled_by' = 'candidate'
      then jsonb_build_object('label', 'The candidate')
    when tbl = 'calendar_logins'
      then jsonb_build_object('id', coalesce(now_, was) ->> 'profile_id',
                              'id2', coalesce(now_, was) ->> 'client_user_id')
    when tbl = 'hiring_mailbox'
      then jsonb_build_object('id', coalesce(now_, was) ->> 'connected_by')
    when tbl = 'app_hiring_mail'
      then jsonb_build_object('id', now_ ->> 'sent_by')
    else jsonb_build_object('label', 'The system')
  end;
$$;

-- The one trigger behind every table: after each statement, the rows it
-- added, changed or removed. A big batch (an import) becomes one line.
create or replace function private.log_rows()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  tbl text := tg_table_name;
  actor uuid := private.log_actor();
  cols text[] := private.log_key_cols(tg_relid);
  batch jsonb;
  total integer;
  verb text := case tg_op when 'INSERT' then 'added' when 'DELETE' then 'removed' else 'changed' end;
begin
  if actor is null and not private.log_without_person(tbl) then
    return null;
  end if;

  if tg_op = 'INSERT' then
    select coalesce(jsonb_agg(jsonb_build_object('now', to_jsonb(r))), '[]'::jsonb)
      into batch from new_rows r;
  elsif tg_op = 'DELETE' then
    select coalesce(jsonb_agg(jsonb_build_object('was', to_jsonb(r))), '[]'::jsonb)
      into batch from old_rows r;
  else
    select coalesce(jsonb_agg(jsonb_build_object('was', o.j, 'now', n.j)), '[]'::jsonb)
      into batch
      from (select to_jsonb(r) j from old_rows r) o
      join (select to_jsonb(r) j from new_rows r) n
        on private.log_key(o.j, cols) = private.log_key(n.j, cols);
  end if;

  -- Only the rows where something worth saying changed.
  select coalesce(jsonb_agg(x), '[]'::jsonb) into batch
  from (
    select jsonb_build_object(
      'key', private.log_key(coalesce(e -> 'now', e -> 'was'), cols),
      'label', private.log_label(tbl, coalesce(e -> 'now', e -> 'was')),
      'changes', private.log_diff(tbl, e -> 'was', e -> 'now'),
      'fallback', private.log_fallback(tbl, tg_op, e -> 'was', e -> 'now')
    ) x
    from jsonb_array_elements(batch) e
    where not (tbl = 'app_hiring_mail' and (tg_op <> 'INSERT' or e -> 'now' ->> 'sent_by' is null))
      -- A task's automatic update lines ("changed the status...") repeat
      -- the change already logged on the task itself.
      and not (tbl = 'app_work_task_messages'
               and coalesce(e -> 'now' ->> 'activity', e -> 'was' ->> 'activity', '') <> '')
  ) kept
  where x -> 'changes' <> '{}'::jsonb or tg_op <> 'UPDATE';

  total := jsonb_array_length(batch);
  if total = 0 then
    return null;
  end if;

  if total <= 20 then
    insert into private.activity_log (
      actor_id, actor_label, action, area, entity_table, entity_id, label, changes
    )
    select
      coalesce(actor, nullif(e -> 'fallback' ->> 'id', '')::uuid, nullif(e -> 'fallback' ->> 'id2', '')::uuid),
      case when actor is null then coalesce(e -> 'fallback' ->> 'label', '') else '' end,
      case when tbl = 'app_hiring_mail' then 'emailed'
           when tbl in ('calendar_logins', 'hiring_mailbox') and tg_op = 'INSERT' then 'connected'
           when tbl in ('calendar_logins', 'hiring_mailbox') and tg_op = 'DELETE' then 'disconnected'
           else verb end,
      private.log_area(tbl), tbl, e ->> 'key', e ->> 'label', e -> 'changes'
    from jsonb_array_elements(batch) e;
  else
    insert into private.activity_log (
      actor_id, actor_label, action, area, entity_table, label, details
    ) values (
      actor,
      case when actor is null then 'The system' else '' end,
      verb, private.log_area(tbl), tbl, '',
      jsonb_build_object(
        'count', total,
        'examples', (select jsonb_agg(e ->> 'label') from (
          select e from jsonb_array_elements(batch) e limit 5) five),
        'fields', (select jsonb_agg(distinct f) from jsonb_array_elements(batch) e,
          jsonb_object_keys(e -> 'changes') f)
      )
    );
  end if;
  return null;
exception when others then
  -- Logging must never stop the change itself.
  raise warning 'activity log skipped on %: %', tbl, sqlerrm;
  return null;
end;
$$;

-- Older audit lines (copied keys, client portal visits...) join the log.
create or replace function private.log_audit_copy()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into private.activity_log (at, actor_id, action, area, entity_table, entity_id, label, details)
  select r.occurred_at, coalesce(r.actor_id, r.client_actor_id), r.action,
    case split_part(r.action, '.', 1)
      when 'credential' then 'Projects' when 'project' then 'Projects'
      when 'client' then 'Clients' when 'member' then 'Team' else 'Other' end,
    coalesce(r.resource_type, ''), coalesce(r.resource_id::text, ''),
    left(coalesce(r.metadata ->> 'name', r.metadata ->> 'title', r.metadata ->> 'label', ''), 200),
    coalesce(r.metadata, '{}'::jsonb)
  from new_rows r;
  return null;
exception when others then
  raise warning 'activity log skipped an audit line: %', sqlerrm;
  return null;
end;
$$;

-- Sign-ins.
create or replace function private.log_sign_in()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into private.activity_log (actor_id, action, area, details)
  values (new.user_id, 'signed_in', 'Account', jsonb_build_object(
    'device', left(coalesce(new.user_agent, ''), 300)));
  return null;
exception when others then
  raise warning 'activity log skipped a sign-in: %', sqlerrm;
  return null;
end;
$$;

drop trigger if exists log_sign_in on auth.sessions;
create trigger log_sign_in after insert on auth.sessions
  for each row execute function private.log_sign_in();

drop trigger if exists log_audit_copy on public.app_audit_logs;
create trigger log_audit_copy after insert on public.app_audit_logs
  referencing new table as new_rows
  for each statement execute function private.log_audit_copy();

-- Every dashboard table, except the ones that only record reading,
-- presence, delivery and background jobs.
do $$
declare
  t record;
  skipped text[] := array[
    'app_notifications', 'app_push_devices', 'app_push_retries', 'app_presence',
    'app_chat_reads', 'app_channel_reads', 'app_announcement_reads', 'app_audit_logs',
    'app_client_signin_attempts', 'app_password_resets', 'app_sales_events',
    'app_sales_jobs', 'app_sales_job_sources', 'app_sales_unlinked',
    'app_card_carry_dismissals', 'app_meeting_emails', 'app_meeting_events',
    'app_client_meeting_reminders', 'app_client_registrations',
    'app_work_task_moves', 'app_contract_events'
  ];
begin
  for t in
    select n.nspname as schema, c.relname as name
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where c.relkind = 'r'
      and ((n.nspname = 'public' and (c.relname like 'app\_%' or c.relname = 'cms_pages')
            and not c.relname = any(skipped))
        or (n.nspname = 'private' and c.relname in ('calendar_logins', 'hiring_mailbox')))
  loop
    execute format('drop trigger if exists log_added on %I.%I', t.schema, t.name);
    execute format('drop trigger if exists log_changed on %I.%I', t.schema, t.name);
    execute format('drop trigger if exists log_removed on %I.%I', t.schema, t.name);
    execute format('create trigger log_added after insert on %I.%I referencing new table as new_rows for each statement execute function private.log_rows()', t.schema, t.name);
    execute format('create trigger log_changed after update on %I.%I referencing old table as old_rows new table as new_rows for each statement execute function private.log_rows()', t.schema, t.name);
    execute format('create trigger log_removed after delete on %I.%I referencing old table as old_rows for each statement execute function private.log_rows()', t.schema, t.name);
  end loop;
end;
$$;

-- Something sensitive was opened (a CV, an attachment): written by the
-- server for the person who opened it.
create or replace function public.app_activity_note(payload jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into private.activity_log (actor_id, action, area, entity_table, entity_id, label, details)
  values (
    nullif(payload ->> 'actor', '')::uuid,
    left(coalesce(payload ->> 'action', 'opened'), 40),
    left(coalesce(payload ->> 'area', ''), 40),
    left(coalesce(payload ->> 'table', ''), 80),
    left(coalesce(payload ->> 'entityId', ''), 80),
    left(coalesce(payload ->> 'label', ''), 200),
    coalesce(payload -> 'details', '{}'::jsonb)
  );
$$;
revoke all on function public.app_activity_note(jsonb) from public, anon, authenticated;
grant execute on function public.app_activity_note(jsonb) to service_role;

-- Reading it: only the log readers.
create or replace function public.app_activity_can_read()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from private.log_readers r where r.profile_id = auth.uid());
$$;

create or replace function public.app_activity_list(
  before_id bigint default null,
  person uuid default null,
  area_name text default null,
  search text default null,
  lim integer default 80
)
returns setof jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', l.id, 'at', l.at, 'actorId', l.actor_id,
    'actorName', coalesce(nullif(private.log_name(l.actor_id), ''), nullif(l.actor_label, ''), 'The system'),
    'outside', exists (select 1 from public.app_client_users c where c.id = l.actor_id),
    'action', l.action, 'area', l.area, 'table', l.entity_table,
    'entityId', l.entity_id, 'label', l.label, 'changes', l.changes, 'details', l.details
  )
  from private.activity_log l
  where public.app_activity_can_read()
    and (before_id is null or l.id < before_id)
    and (person is null or l.actor_id = person)
    and (area_name is null or l.area = area_name)
    and (search is null or search = ''
      or l.label ilike '%' || search || '%'
      or l.changes::text ilike '%' || search || '%'
      or private.log_name(l.actor_id) ilike '%' || search || '%')
  order by l.id desc
  limit least(greatest(lim, 1), 200);
$$;

-- Everyone who appears in the log, for the person filter.
create or replace function public.app_activity_people()
returns table (id uuid, name text, outside boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.name, p.outside from (
    select distinct l.actor_id as id, private.log_name(l.actor_id) as name,
      exists (select 1 from public.app_client_users c where c.id = l.actor_id) as outside
    from private.activity_log l
    where l.actor_id is not null
  ) p
  where public.app_activity_can_read() and p.name <> ''
  order by p.outside, p.name;
$$;

-- Names for the ids inside changes (people, projects, campaigns...).
create or replace function public.app_activity_names(ids uuid[])
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case when not public.app_activity_can_read() then '{}'::jsonb else coalesce((
    select jsonb_object_agg(id, name) from (
      select p.id, coalesce(nullif(p.full_name, ''), 'someone') name from public.app_profiles p where p.id = any(ids)
      union all select c.id, coalesce(nullif(c.full_name, ''), c.email) from public.app_client_users c where c.id = any(ids)
      union all select x.id, x.name from public.app_projects x where x.id = any(ids)
      union all select x.id, x.name from public.app_work_projects x where x.id = any(ids)
      union all select x.id, x.title from public.app_hiring_campaigns x where x.id = any(ids)
      union all select x.id, x.full_name from public.app_hiring_applications x where x.id = any(ids)
      union all select x.id, 'T-' || x.number || ' ' || x.title from public.app_work_tasks x where x.id = any(ids)
      union all select x.id, x.name from public.app_clients x where x.id = any(ids)
      union all select x.id, x.name from public.app_channels x where x.id = any(ids)
    ) named where name is not null
  ), '{}'::jsonb) end;
$$;

revoke all on function
  public.app_activity_can_read(),
  public.app_activity_list(bigint, uuid, text, text, integer),
  public.app_activity_people(),
  public.app_activity_names(uuid[])
from public, anon;
grant execute on function
  public.app_activity_can_read(),
  public.app_activity_list(bigint, uuid, text, text, integer),
  public.app_activity_people(),
  public.app_activity_names(uuid[])
to authenticated;

-- The older audit lines, once.
insert into private.activity_log (at, actor_id, action, area, entity_table, entity_id, label, details)
select r.occurred_at, coalesce(r.actor_id, r.client_actor_id), r.action,
  case split_part(r.action, '.', 1)
    when 'credential' then 'Projects' when 'project' then 'Projects'
    when 'client' then 'Clients' when 'member' then 'Team' else 'Other' end,
  coalesce(r.resource_type, ''), coalesce(r.resource_id::text, ''),
  left(coalesce(r.metadata ->> 'name', r.metadata ->> 'title', r.metadata ->> 'label', ''), 200),
  coalesce(r.metadata, '{}'::jsonb)
from public.app_audit_logs r
where not exists (select 1 from private.activity_log)
order by r.occurred_at, r.id;
