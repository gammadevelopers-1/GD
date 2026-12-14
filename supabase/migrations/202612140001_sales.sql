-- Sales: one page per prospect, from the first LinkedIn message to the close.
-- The tables are closed to everyone. The portal reads and writes through the
-- functions below, and each one checks who is asking.

-- ---------------------------------------------------------------------------
-- Who can use it
-- ---------------------------------------------------------------------------

-- Owners always have all three.
alter table public.app_profiles
  add column if not exists sales_access boolean not null default false,
  add column if not exists sales_setup boolean not null default false,
  add column if not exists sales_review boolean not null default false;

create or replace function private.in_sales(target uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.app_profiles p
    where p.id = target
      and p.is_active
      and p.archived_at is null
      and (p.role = 'owner' or p.sales_access)
  );
$$;

create or replace function private.can_sell()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.in_sales((select auth.uid()));
$$;

create or replace function private.require_sales(need text default 'use')
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.app_profiles p
    where p.id = (select auth.uid())
      and p.is_active
      and p.archived_at is null
      and (
        p.role = 'owner'
        or (p.sales_access and (
          need = 'use'
          or (need = 'setup' and p.sales_setup)
          or (need = 'review' and p.sales_review)
        ))
      )
  ) then
    raise exception 'You do not have access to this part of Sales.' using errcode = '42501';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table if not exists public.app_sales_settings (
  id boolean primary key default true check (id),
  host_id uuid references public.app_profiles(id) on delete set null,
  timezone text not null default 'Asia/Karachi',
  day_from text not null default '18:00' check (day_from ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  -- At or before day_from means it runs past midnight.
  day_to text not null default '23:00' check (day_to ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  work_days integer[] not null default '{1,2,3,4,5}',
  call_minutes integer not null default 30 check (call_minutes between 15 and 120),
  remind_minutes integer not null default 60 check (remind_minutes between 10 and 1440),
  digest_time text not null default '09:00' check (digest_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  digest_on date,
  message_gap_days integer not null default 3 check (message_gap_days between 1 and 30),
  max_messages integer not null default 4 check (max_messages between 1 and 12),
  jobs_ran_at timestamptz,
  updated_at timestamptz not null default now()
);

insert into public.app_sales_settings (id, host_id)
select true, (
  select p.id from public.app_profiles p
  where p.role = 'owner' and p.is_active and p.archived_at is null
  order by (p.full_name ilike 'ghulam%') desc, p.created_at
  limit 1
)
on conflict (id) do nothing;

-- The Google login of the host. The refresh token is encrypted by the server.
create table if not exists public.app_sales_google (
  id boolean primary key default true check (id),
  account_email text not null,
  calendar_id text not null default 'primary',
  ciphertext text not null,
  nonce text not null,
  auth_tag text not null,
  key_version integer not null,
  connected_by uuid references public.app_profiles(id) on delete set null,
  connected_at timestamptz not null default now(),
  last_ok_at timestamptz,
  last_error text
);

create table if not exists public.app_sales_profiles (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  linkedin_url text,
  region text not null default '' check (char_length(region) <= 120),
  industry text not null default '' check (char_length(industry) <= 120),
  offer text not null default '' check (char_length(offer) <= 300),
  created_at timestamptz not null default now(),
  archived_at timestamptz
);

create table if not exists public.app_sales_campaigns (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  profile_id uuid references public.app_sales_profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  archived_at timestamptz
);

create table if not exists public.app_sales_imports (
  id uuid primary key default gen_random_uuid(),
  file_name text not null check (char_length(file_name) <= 200),
  added integer not null default 0,
  skipped integer not null default 0,
  created_by uuid references public.app_profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

-- linkedin.com/in/Sara-Malik/?x=1 and http://pk.linkedin.com/in/sara-malik are one person.
create or replace function private.linkedin_key(url text)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(
    regexp_replace(
      regexp_replace(
        regexp_replace(lower(btrim(url)), '^(https?://)?([a-z0-9-]+\.)?linkedin\.com/', ''),
        '[?#].*$', ''),
      '/+$', ''),
    '');
$$;

create table if not exists public.app_sales_people (
  id uuid primary key default gen_random_uuid(),
  full_name text not null check (char_length(full_name) between 1 and 160),
  linkedin_url text not null check (linkedin_url ~* '^https://([a-z0-9-]+\.)?linkedin\.com/.+' and char_length(linkedin_url) <= 500),
  linkedin_key text not null generated always as (private.linkedin_key(linkedin_url)) stored unique,
  chat_url text check (chat_url ~ '^https://' and char_length(chat_url) <= 500),
  company text not null default '' check (char_length(company) <= 200),
  role_kind text check (role_kind in ('founder', 'owner', 'other')),
  job_title text not null default '' check (char_length(job_title) <= 200),
  email text check (email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' and char_length(email) <= 254),
  phone text check (char_length(phone) <= 40),
  location text not null default '' check (char_length(location) <= 200),
  timezone text check (char_length(timezone) <= 64),
  background text not null default '' check (char_length(background) <= 8000),
  reason text not null default '' check (char_length(reason) <= 4000),
  reply_summary text not null default '' check (char_length(reply_summary) <= 8000),
  offered text not null default '' check (char_length(offered) <= 4000),
  profile_id uuid references public.app_sales_profiles(id) on delete set null,
  campaign_id uuid references public.app_sales_campaigns(id) on delete set null,
  owner_id uuid references public.app_profiles(id) on delete set null,
  stage text not null default 'sourced' check (stage in (
    'sourced', 'request_sent', 'connected', 'messaged', 'replied',
    'meeting_booked', 'meeting_done', 'proposal_sent', 'won', 'lost', 'nurture'
  )),
  stage_at timestamptz not null default now(),
  -- The highest stage ever reached, 1 to 9. The funnel counts this.
  furthest integer not null default 1 check (furthest between 1 and 9),
  temperature text not null default 'cold' check (temperature in ('cold', 'warm', 'hot')),
  request_sent_on date,
  connected_on date,
  message_number integer not null default 0 check (message_number between 0 and 50),
  last_message_on date,
  next_message_on date,
  replied_on date,
  proposal_url text check (proposal_url ~ '^https?://' and char_length(proposal_url) <= 500),
  proposal_sent_on date,
  won_service text check (char_length(won_service) <= 200),
  won_value numeric(14, 2) check (won_value > 0),
  won_currency text check (won_currency in ('USD', 'GBP', 'EUR', 'AED', 'SAR', 'PKR')),
  won_on date,
  lost_reason text check (char_length(lost_reason) <= 1000),
  lost_on date,
  revisit_on date,
  import_id uuid references public.app_sales_imports(id) on delete set null,
  created_by uuid references public.app_profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);

create index if not exists app_sales_people_stage_idx on public.app_sales_people (stage, stage_at desc) where archived_at is null;
create index if not exists app_sales_people_created_idx on public.app_sales_people (created_at desc) where archived_at is null;
create index if not exists app_sales_people_message_idx on public.app_sales_people (next_message_on) where next_message_on is not null;

create table if not exists public.app_sales_meetings (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references public.app_sales_people(id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  host_id uuid references public.app_profiles(id) on delete set null,
  booked_by uuid references public.app_profiles(id) on delete set null,
  status text not null default 'booked' check (status in ('booked', 'done', 'no_show', 'cancelled')),
  -- What was known before the call. Follows the person until the call starts, then stays.
  context jsonb not null default '{}'::jsonb,
  notes text not null default '' check (char_length(notes) <= 20000),
  outcome text check (outcome in ('hot', 'warm', 'cold')),
  saved_at timestamptz,
  saved_by uuid references public.app_profiles(id) on delete set null,
  cancel_reason text check (char_length(cancel_reason) <= 500),
  google_event_id text,
  google_link text,
  meet_url text,
  -- off: no Google Calendar connected when it was booked.
  sync_state text not null default 'off' check (sync_state in ('off', 'synced', 'failed')),
  sync_error text,
  scheduled_at timestamptz not null default now(),
  reminded_at timestamptz,
  notes_reminded_at timestamptz,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);

create index if not exists app_sales_meetings_person_idx on public.app_sales_meetings (person_id, starts_at desc);
create index if not exists app_sales_meetings_time_idx on public.app_sales_meetings (starts_at) where status = 'booked';

create table if not exists public.app_sales_steps (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references public.app_sales_people(id) on delete cascade,
  meeting_id uuid references public.app_sales_meetings(id) on delete set null,
  title text not null check (char_length(title) between 1 and 300),
  -- theirs is something the prospect promised, so it has no owner on our side.
  side text not null check (side in ('ours', 'theirs')),
  owner_id uuid references public.app_profiles(id) on delete set null,
  due_on date not null,
  done_at timestamptz,
  done_by uuid references public.app_profiles(id) on delete set null,
  created_by uuid references public.app_profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  archived_at timestamptz
);

create index if not exists app_sales_steps_person_idx on public.app_sales_steps (person_id, due_on) where archived_at is null;
create index if not exists app_sales_steps_open_idx on public.app_sales_steps (due_on) where done_at is null and archived_at is null;

create table if not exists public.app_sales_files (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references public.app_sales_people(id) on delete cascade,
  meeting_id uuid references public.app_sales_meetings(id) on delete set null,
  direction text not null check (direction in ('received', 'sent')),
  name text not null check (char_length(name) between 1 and 200),
  url text check (url ~ '^https?://' and char_length(url) <= 1000),
  storage_path text unique,
  mime_type text,
  size_bytes bigint,
  added_by uuid references public.app_profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  archived_at timestamptz,
  check ((url is null) <> (storage_path is null))
);

create index if not exists app_sales_files_person_idx on public.app_sales_files (person_id, created_at desc) where archived_at is null;

create table if not exists public.app_sales_events (
  id bigint generated always as identity primary key,
  person_id uuid not null references public.app_sales_people(id) on delete cascade,
  meeting_id uuid references public.app_sales_meetings(id) on delete set null,
  kind text not null check (kind in (
    'added', 'note', 'message_sent', 'message_received', 'stage', 'temperature',
    'context', 'owner', 'meeting', 'step', 'file'
  )),
  title text not null check (char_length(title) <= 300),
  body text check (char_length(body) <= 8000),
  actor_id uuid references public.app_profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists app_sales_events_person_idx on public.app_sales_events (person_id, id desc);

do $$
declare
  t text;
begin
  foreach t in array array[
    'app_sales_settings', 'app_sales_google', 'app_sales_profiles', 'app_sales_campaigns',
    'app_sales_imports', 'app_sales_people', 'app_sales_meetings', 'app_sales_steps',
    'app_sales_files', 'app_sales_events'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from public, anon, authenticated', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Files
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit)
values ('app-sales-files', 'app-sales-files', false, 26214400)
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit;

grant execute on function private.can_sell() to authenticated;

drop policy if exists "sales_files_select" on storage.objects;
create policy "sales_files_select" on storage.objects for select to authenticated
  using (bucket_id = 'app-sales-files' and (select private.can_sell()));

drop policy if exists "sales_files_insert" on storage.objects;
create policy "sales_files_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'app-sales-files' and (select private.can_sell()));

-- ---------------------------------------------------------------------------
-- The bell
-- ---------------------------------------------------------------------------

alter table public.app_notifications
  drop constraint if exists app_notifications_kind_known;

alter table public.app_notifications
  add constraint app_notifications_kind_known check (
    kind in (
      'env_access',
      'project_member',
      'project_lead',
      'week_planned',
      'task_assigned',
      'session_revoked',
      'sales_meeting',
      'sales_meeting_soon',
      'sales_notes_due',
      'sales_step',
      'sales_follow_up'
    )
  );

-- ---------------------------------------------------------------------------
-- Small helpers
-- ---------------------------------------------------------------------------

create or replace function private.sales_today()
returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone s.timezone)::date from public.app_sales_settings s where s.id;
$$;

create or replace function private.sales_rank(stage text)
returns integer
language sql
immutable
set search_path = ''
as $$
  select coalesce(array_position(array[
    'sourced', 'request_sent', 'connected', 'messaged', 'replied',
    'meeting_booked', 'meeting_done', 'proposal_sent', 'won'
  ], stage), 0);
$$;

create or replace function private.sales_stage_label(stage text)
returns text
language sql
immutable
set search_path = ''
as $$
  select upper(left(stage, 1)) || replace(substr(stage, 2), '_', ' ');
$$;

create or replace function private.sales_name(target uuid)
returns text
language sql
stable
set search_path = ''
as $$
  select coalesce(p.display_name, p.full_name) from public.app_profiles p where p.id = target;
$$;

create or replace function private.sales_log(
  person_id uuid, kind text, title text, body text default null, meeting_id uuid default null
)
returns void
language sql
set search_path = ''
as $$
  insert into public.app_sales_events (person_id, kind, title, body, meeting_id, actor_id)
  values (person_id, kind, left(title, 300), left(nullif(btrim(body), ''), 8000), meeting_id, (select auth.uid()));
$$;

create or replace function private.sales_day(at timestamptz)
returns text
language sql
stable
set search_path = ''
as $$
  select to_char(at at time zone s.timezone, 'Dy DD Mon, FMHH12:MI AM')
  from public.app_sales_settings s where s.id;
$$;

create or replace function private.sales_context(p public.app_sales_people)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'fullName', p.full_name, 'linkedinUrl', p.linkedin_url, 'chatUrl', p.chat_url,
    'company', p.company, 'roleKind', p.role_kind, 'jobTitle', p.job_title,
    'background', p.background, 'reason', p.reason,
    'replySummary', p.reply_summary, 'offered', p.offered
  );
$$;

-- Gate one: no context, no booking.
create or replace function private.sales_missing(p public.app_sales_people)
returns text
language sql
stable
set search_path = ''
as $$
  select nullif(concat_ws(', ',
    case when btrim(p.company) = '' then 'company' end,
    case when p.role_kind is null or (p.role_kind = 'other' and btrim(p.job_title) = '') then 'role' end,
    case when btrim(p.background) = '' then 'background' end,
    case when btrim(p.reason) = '' then 'why they are coming' end
  ), '');
$$;

-- Gate two: no notes, no close.
create or replace function private.sales_open_call(target uuid)
returns text
language sql
stable
set search_path = ''
as $$
  select case
    when exists (
      select 1 from public.app_sales_meetings m
      where m.person_id = target and m.status = 'booked' and m.ends_at <= now()
    ) then 'The last call has no notes yet. Open it, add notes and a next step, then save it.'
    when not exists (
      select 1 from public.app_sales_meetings m
      where m.person_id = target and m.status = 'done'
    ) then 'This needs a finished call with notes and a next step first.'
  end;
$$;

create or replace function private.sales_upcoming(target uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1 from public.app_sales_meetings m
    where m.person_id = target and m.status = 'booked' and m.ends_at > now()
  );
$$;

create or replace function private.sales_next_message(sent_on date, number integer)
returns date
language sql
stable
set search_path = ''
as $$
  select case when number < s.max_messages then sent_on + s.message_gap_days end
  from public.app_sales_settings s where s.id;
$$;

create or replace function private.sales_person_saving()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  if tg_op = 'INSERT' or new.stage is distinct from old.stage then
    if tg_op = 'UPDATE' then new.stage_at := now(); end if;
    new.furthest := greatest(new.furthest, private.sales_rank(new.stage), 1);
    if new.stage <> 'messaged' then new.next_message_on := null; end if;
    if new.stage <> 'nurture' then new.revisit_on := null; end if;
    if new.stage <> 'lost' then new.lost_reason := null; new.lost_on := null; end if;
  end if;
  return new;
end;
$$;

drop trigger if exists app_sales_people_saving on public.app_sales_people;
create trigger app_sales_people_saving
  before insert or update on public.app_sales_people
  for each row execute function private.sales_person_saving();

create or replace function private.sales_person_saved()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  update public.app_sales_meetings m
  set context = private.sales_context(new)
  where m.person_id = new.id and m.status = 'booked' and m.starts_at > now();
  return null;
end;
$$;

drop trigger if exists app_sales_people_saved on public.app_sales_people;
create trigger app_sales_people_saved
  after update on public.app_sales_people
  for each row execute function private.sales_person_saved();

-- Parked leads come back to Replied on their day.
create or replace function private.sales_wake()
returns void
language plpgsql
set search_path = ''
as $$
declare
  lead record;
begin
  for lead in
    update public.app_sales_people p
    set stage = 'replied'
    where p.stage = 'nurture' and p.revisit_on <= private.sales_today() and p.archived_at is null
    returning p.id, p.full_name, p.owner_id
  loop
    insert into public.app_sales_events (person_id, kind, title)
    values (lead.id, 'stage', 'Revisit date reached, back to Replied');
    insert into public.app_notifications (profile_id, kind, title, href)
    select lead.owner_id, 'sales_follow_up', left('Time to get back to ' || lead.full_name, 160), '/sales/people/' || lead.id
    where private.in_sales(lead.owner_id);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- The calendar shared with /book
-- ---------------------------------------------------------------------------

create or replace function private.sales_slot_free(slot_start timestamptz, slot_end timestamptz, except_id uuid default null)
returns boolean
language sql
stable
set search_path = ''
as $$
  select not exists (
    select 1 from public.app_sales_meetings m
    where m.status = 'booked' and (except_id is null or m.id <> except_id)
      and m.starts_at < slot_end and m.ends_at > slot_start
  ) and not exists (
    select 1 from public.app_meetings m
    where m.status = 'booked' and m.starts_at < slot_end and m.ends_at > slot_start
  );
$$;

-- Stops /book and Sales taking the same slot.
create or replace function private.app_meeting_avoids_sales()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'booked' and exists (
    select 1 from public.app_sales_meetings m
    where m.status = 'booked' and m.starts_at < new.ends_at and m.ends_at > new.starts_at
  ) then
    raise exception 'slot_taken' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists app_meetings_avoid_sales on public.app_meetings;
create trigger app_meetings_avoid_sales
  before insert or update of starts_at, ends_at, status on public.app_meetings
  for each row execute function private.app_meeting_avoids_sales();

-- Same as before, with sales calls added to busy.
create or replace function public.app_booking_calendar(except_token uuid default null)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'settings', jsonb_build_object(
      'hostName', s.host_name,
      'hostTitle', s.host_title,
      'notifyEmails', to_jsonb(s.notify_emails),
      'meetingTitle', s.meeting_title,
      'meetingUrl', s.meeting_url,
      'durationMinutes', s.duration_minutes,
      'stepMinutes', s.step_minutes,
      'bufferMinutes', s.buffer_minutes,
      'timezone', s.timezone,
      'weeklyHours', s.weekly_hours,
      'daysOff', to_jsonb(s.days_off),
      'minNoticeHours', s.min_notice_hours,
      'maxDaysAhead', s.max_days_ahead,
      'reminderTime', s.reminder_time,
      'isAccepting', s.is_accepting,
      'remindersRanAt', s.reminders_ran_at
    ),
    'blocks', coalesce((
      select jsonb_agg(jsonb_build_object(
        'startsAt', b.starts_at, 'endsAt', b.ends_at, 'label', b.label
      ) order by b.starts_at)
      from public.app_booking_blocks b
      where b.ends_at > now()
    ), '[]'::jsonb),
    'questions', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', q.id, 'kind', q.kind, 'label', q.label, 'hint', q.hint,
        'placeholder', q.placeholder, 'options', to_jsonb(q.options),
        'required', q.required, 'visible', q.visible, 'core', q.core
      ) order by q.position, q.id)
      from public.app_booking_questions q
    ), '[]'::jsonb),
    'busy', coalesce((
      select jsonb_agg(jsonb_build_object(
        'startsAt', busy.starts_at, 'endsAt', busy.ends_at
      ) order by busy.starts_at)
      from (
        select m.starts_at, m.ends_at
        from public.app_meetings m
        where m.status = 'booked'
          and m.ends_at > now() - interval '1 day'
          and (except_token is null or m.manage_token <> except_token)
        union all
        select c.starts_at, c.ends_at
        from public.app_sales_meetings c
        where c.status = 'booked' and c.ends_at > now() - interval '1 day'
      ) busy
    ), '[]'::jsonb)
  )
  from public.app_booking_settings s
  where s.id;
$$;

-- ---------------------------------------------------------------------------
-- What the screens read
-- ---------------------------------------------------------------------------

create or replace function private.sales_meeting_json(m public.app_sales_meetings)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', m.id, 'personId', m.person_id,
    'startsAt', m.starts_at, 'endsAt', m.ends_at, 'status', m.status,
    'host', private.sales_name(m.host_id), 'bookedBy', private.sales_name(m.booked_by),
    'context', m.context, 'notes', m.notes, 'outcome', m.outcome,
    'savedAt', m.saved_at, 'savedBy', private.sales_name(m.saved_by),
    'cancelReason', m.cancel_reason,
    'meetUrl', m.meet_url, 'googleLink', m.google_link,
    'syncState', m.sync_state, 'syncError', m.sync_error,
    'name', p.full_name, 'company', p.company, 'temperature', p.temperature,
    'timezone', p.timezone, 'email', p.email
  )
  from public.app_sales_people p where p.id = m.person_id;
$$;

create or replace function private.sales_step_json(s public.app_sales_steps)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', s.id, 'personId', s.person_id, 'meetingId', s.meeting_id,
    'title', s.title, 'side', s.side, 'ownerId', s.owner_id,
    'owner', private.sales_name(s.owner_id), 'dueOn', s.due_on,
    'doneAt', s.done_at, 'name', p.full_name, 'company', p.company
  )
  from public.app_sales_people p where p.id = s.person_id;
$$;

create or replace function private.sales_file_json(f public.app_sales_files)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', f.id, 'meetingId', f.meeting_id, 'direction', f.direction, 'name', f.name,
    'url', f.url, 'sizeBytes', f.size_bytes, 'mimeType', f.mime_type,
    'addedBy', private.sales_name(f.added_by), 'createdAt', f.created_at
  );
$$;

create or replace function private.sales_steps_of(target uuid, only_meeting uuid default null)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(jsonb_agg(private.sales_step_json(s) order by s.done_at nulls first, s.due_on, s.created_at), '[]'::jsonb)
  from public.app_sales_steps s
  where s.person_id = target and s.archived_at is null
    and (only_meeting is null or s.meeting_id = only_meeting);
$$;

create or replace function private.sales_files_of(target uuid, only_meeting uuid default null)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(jsonb_agg(private.sales_file_json(f) order by f.created_at desc), '[]'::jsonb)
  from public.app_sales_files f
  where f.person_id = target and f.archived_at is null
    and (only_meeting is null or f.meeting_id = only_meeting);
$$;

-- One card or one table row.
create or replace function private.sales_card(p public.app_sales_people)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p.id, 'fullName', p.full_name, 'company', p.company,
    'jobTitle', p.job_title, 'roleKind', p.role_kind, 'linkedinUrl', p.linkedin_url,
    'stage', p.stage, 'stageAt', p.stage_at, 'temperature', p.temperature,
    'profile', (select x.name from public.app_sales_profiles x where x.id = p.profile_id),
    'campaign', (select x.name from public.app_sales_campaigns x where x.id = p.campaign_id),
    'owner', private.sales_name(p.owner_id),
    'requestSentOn', p.request_sent_on, 'connectedOn', p.connected_on,
    'messageNumber', p.message_number, 'nextMessageOn', p.next_message_on,
    'replySummary', left(p.reply_summary, 300), 'proposalUrl', p.proposal_url,
    'wonService', p.won_service, 'wonValue', p.won_value, 'wonCurrency', p.won_currency,
    'lostReason', p.lost_reason, 'revisitOn', p.revisit_on, 'createdAt', p.created_at,
    'nextStepOn', (
      select min(s.due_on) from public.app_sales_steps s
      where s.person_id = p.id and s.done_at is null and s.archived_at is null
    ),
    'meeting', (
      select jsonb_build_object('id', m.id, 'startsAt', m.starts_at, 'endsAt', m.ends_at)
      from public.app_sales_meetings m
      where m.person_id = p.id and m.status = 'booked'
      order by m.starts_at limit 1
    )
  );
$$;

create or replace function private.sales_overdue(p public.app_sales_people)
returns boolean
language sql
stable
set search_path = ''
as $$
  select p.next_message_on < private.sales_today()
    or exists (
      select 1 from public.app_sales_steps s
      where s.person_id = p.id and s.done_at is null and s.archived_at is null
        and s.due_on < private.sales_today()
    )
    or exists (
      select 1 from public.app_sales_meetings m
      where m.person_id = p.id and m.status = 'booked' and m.ends_at <= now()
    );
$$;

create or replace function private.sales_matches(p public.app_sales_people, f jsonb)
returns boolean
language sql
stable
set search_path = ''
as $$
  select p.archived_at is null
    and (f ->> 'profile' is null or p.profile_id = (f ->> 'profile')::uuid)
    and (f ->> 'campaign' is null or p.campaign_id = (f ->> 'campaign')::uuid)
    and (f ->> 'owner' is null or p.owner_id = (f ->> 'owner')::uuid)
    and (f ->> 'temperature' is null or p.temperature = f ->> 'temperature')
    and (f ->> 'stage' is null or p.stage = f ->> 'stage')
    and (f ->> 'overdue' is null or coalesce(private.sales_overdue(p), false))
    and (f ->> 'search' is null or
      (p.full_name || ' ' || p.company || ' ' || p.linkedin_key || ' ' || p.job_title)
        ilike '%' || replace(replace(replace(f ->> 'search', '\', '\\'), '%', '\%'), '_', '\_') || '%');
$$;

create or replace function public.app_sales_access()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select jsonb_build_object(
      'use', p.role = 'owner' or p.sales_access,
      'setup', p.role = 'owner' or (p.sales_access and p.sales_setup),
      'review', p.role = 'owner' or (p.sales_access and p.sales_review),
      'owner', p.role = 'owner'
    )
    from public.app_profiles p
    where p.id = (select auth.uid()) and p.is_active and p.archived_at is null
  ), '{"use":false,"setup":false,"review":false,"owner":false}'::jsonb);
$$;

create or replace function public.app_sales_options()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_sales();
  return (
    select jsonb_build_object(
      'today', private.sales_today(),
      'settings', jsonb_build_object(
        'hostId', s.host_id, 'host', coalesce(private.sales_name(s.host_id), 'Host'),
        'timezone', s.timezone, 'dayFrom', s.day_from, 'dayTo', s.day_to,
        'workDays', to_jsonb(s.work_days), 'callMinutes', s.call_minutes,
        'remindMinutes', s.remind_minutes, 'digestTime', s.digest_time,
        'messageGapDays', s.message_gap_days, 'maxMessages', s.max_messages,
        'jobsRanAt', s.jobs_ran_at
      ),
      'google', (
        select jsonb_build_object(
          'email', g.account_email, 'connectedAt', g.connected_at,
          'lastOkAt', g.last_ok_at, 'lastError', g.last_error
        ) from public.app_sales_google g where g.id
      ),
      'profiles', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', x.id, 'name', x.name, 'linkedinUrl', x.linkedin_url, 'region', x.region,
          'industry', x.industry, 'offer', x.offer, 'archived', x.archived_at is not null
        ) order by x.archived_at is not null, x.created_at)
        from public.app_sales_profiles x
      ), '[]'::jsonb),
      'campaigns', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', x.id, 'name', x.name, 'profileId', x.profile_id, 'archived', x.archived_at is not null
        ) order by x.archived_at is not null, x.created_at)
        from public.app_sales_campaigns x
      ), '[]'::jsonb),
      'team', coalesce((
        select jsonb_agg(jsonb_build_object('id', p.id, 'name', coalesce(p.display_name, p.full_name)) order by p.full_name)
        from public.app_profiles p
        where p.is_active and p.archived_at is null and (p.role = 'owner' or p.sales_access)
      ), '[]'::jsonb)
    )
    from public.app_sales_settings s where s.id
  );
end;
$$;

create or replace function public.app_sales_calendar(from_at timestamptz, to_at timestamptz)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_sales();
  return jsonb_build_object(
    'meetings', coalesce((
      select jsonb_agg(private.sales_meeting_json(m) order by m.starts_at)
      from public.app_sales_meetings m
      where m.status <> 'cancelled' and m.starts_at < to_at and m.ends_at > from_at
    ), '[]'::jsonb),
    'busy', coalesce((
      select jsonb_agg(jsonb_build_object('startsAt', b.starts_at, 'endsAt', b.ends_at) order by b.starts_at)
      from (
        select m.starts_at, m.ends_at from public.app_meetings m
        where m.status = 'booked' and m.starts_at < to_at and m.ends_at > from_at
        union all
        select k.starts_at, k.ends_at from public.app_booking_blocks k
        where k.starts_at < to_at and k.ends_at > from_at
      ) b
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function private.sales_person_json(p public.app_sales_people)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select private.sales_card(p) || jsonb_build_object(
    'chatUrl', p.chat_url, 'email', p.email, 'phone', p.phone, 'location', p.location,
    'timezone', p.timezone, 'background', p.background, 'reason', p.reason,
    'replySummary', p.reply_summary, 'offered', p.offered,
    'profileId', p.profile_id, 'campaignId', p.campaign_id, 'ownerId', p.owner_id,
    'lastMessageOn', p.last_message_on, 'proposalSentOn', p.proposal_sent_on,
    'wonOn', p.won_on, 'lostOn', p.lost_on, 'missing', private.sales_missing(p)
  );
$$;

create or replace function public.app_sales_person(target uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_sales();
  return (
    select jsonb_build_object(
      'person', private.sales_person_json(p),
      'meetings', coalesce((
        select jsonb_agg(private.sales_meeting_json(m) order by m.starts_at desc)
        from public.app_sales_meetings m where m.person_id = p.id
      ), '[]'::jsonb),
      'steps', private.sales_steps_of(p.id),
      'files', private.sales_files_of(p.id),
      'events', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', e.id, 'kind', e.kind, 'title', e.title, 'body', e.body,
          'meetingId', e.meeting_id, 'actor', private.sales_name(e.actor_id), 'createdAt', e.created_at
        ) order by e.id desc)
        from (
          select * from public.app_sales_events e where e.person_id = p.id order by e.id desc limit 300
        ) e
      ), '[]'::jsonb)
    )
    from public.app_sales_people p where p.id = target and p.archived_at is null
  );
end;
$$;

create or replace function public.app_sales_meeting(target uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_sales();
  return (
    select jsonb_build_object(
      'meeting', private.sales_meeting_json(m),
      'person', private.sales_person_json(p),
      'steps', private.sales_steps_of(p.id, m.id),
      'files', private.sales_files_of(p.id)
    )
    from public.app_sales_meetings m
    join public.app_sales_people p on p.id = m.person_id
    where m.id = target and p.archived_at is null
  );
end;
$$;

create or replace function public.app_sales_find(query text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_sales();
  return coalesce((
    select jsonb_agg(private.sales_person_json(p))
    from (
      select * from public.app_sales_people p
      where private.sales_matches(p, jsonb_build_object('search', nullif(btrim(query), '')))
      order by p.updated_at desc limit 8
    ) p
  ), '[]'::jsonb);
end;
$$;

create or replace function public.app_sales_today(only_mine boolean default false)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  zone text;
  today date;
begin
  perform private.require_sales();
  perform private.sales_wake();
  select s.timezone into zone from public.app_sales_settings s where s.id;
  today := private.sales_today();

  return jsonb_build_object(
    'meetings', coalesce((
      select jsonb_agg(private.sales_meeting_json(m) order by m.starts_at)
      from public.app_sales_meetings m
      join public.app_sales_people p on p.id = m.person_id and p.archived_at is null
      where m.status in ('booked', 'done')
        and (m.starts_at at time zone zone)::date between today and today + 7
        and (not only_mine or me in (m.host_id, m.booked_by, p.owner_id))
    ), '[]'::jsonb),
    'notesDue', coalesce((
      select jsonb_agg(private.sales_meeting_json(m) order by m.starts_at)
      from public.app_sales_meetings m
      join public.app_sales_people p on p.id = m.person_id and p.archived_at is null
      where m.status = 'booked' and m.ends_at <= now()
        and (not only_mine or me in (m.host_id, p.owner_id))
    ), '[]'::jsonb),
    'steps', coalesce((
      select jsonb_agg(private.sales_step_json(s) order by s.due_on, s.created_at)
      from public.app_sales_steps s
      join public.app_sales_people p on p.id = s.person_id and p.archived_at is null
      where s.done_at is null and s.archived_at is null and s.due_on <= today + 7
        and (not only_mine or s.owner_id = me or (s.side = 'theirs' and p.owner_id = me))
    ), '[]'::jsonb),
    'messages', coalesce((
      select jsonb_agg(private.sales_card(p) order by p.next_message_on, p.full_name)
      from (
        select * from public.app_sales_people p
        where p.archived_at is null and p.next_message_on <= today
          and (not only_mine or p.owner_id = me)
        order by p.next_message_on, p.full_name limit 100
      ) p
    ), '[]'::jsonb),
    'messagesTotal', (
      select count(*) from public.app_sales_people p
      where p.archived_at is null and p.next_message_on <= today
        and (not only_mine or p.owner_id = me)
    )
  );
end;
$$;

create or replace function public.app_sales_board(filters jsonb default '{}'::jsonb, per_stage integer default 50)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform private.require_sales();
  perform private.sales_wake();
  return (
    with hits as (
      select p.id, p.stage,
        row_number() over (
          partition by p.stage
          order by coalesce(private.sales_overdue(p), false) desc, p.stage_at desc, p.id
        ) as place,
        count(*) over (partition by p.stage) as total
      from public.app_sales_people p
      where private.sales_matches(p, filters)
    )
    select coalesce(jsonb_object_agg(g.stage, jsonb_build_object('total', g.total, 'cards', g.cards)), '{}'::jsonb)
    from (
      select h.stage, max(h.total) as total,
        jsonb_agg(private.sales_card(p) order by h.place) as cards
      from hits h join public.app_sales_people p on p.id = h.id
      where h.place <= least(per_stage, 200)
      group by h.stage
    ) g
  );
end;
$$;

create or replace function public.app_sales_leads(
  filters jsonb default '{}'::jsonb, sort text default 'newest', skip integer default 0, take integer default 50
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform private.require_sales();
  perform private.sales_wake();
  return jsonb_build_object(
    'total', (select count(*) from public.app_sales_people p where private.sales_matches(p, filters)),
    'rows', coalesce((
      select jsonb_agg(private.sales_person_json(p) order by hit.place)
      from (
        select p.*, row_number() over (order by
          case when sort = 'name' then lower(p.full_name) end,
          case when sort = 'company' then lower(p.company) end,
          case when sort = 'stage' then private.sales_rank(p.stage) end desc,
          case when sort = 'moved' then p.stage_at end desc,
          p.created_at desc, p.id
        ) as place
        from public.app_sales_people p
        where private.sales_matches(p, filters)
        order by place
        offset greatest(skip, 0) limit least(greatest(take, 1), 1000)
      ) hit
      join public.app_sales_people p on p.id = hit.id
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.app_sales_dashboard(since date default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  zone text;
  today date := private.sales_today();
begin
  perform private.require_sales('review');
  select s.timezone into zone from public.app_sales_settings s where s.id;

  return jsonb_build_object(
    'funnel', coalesce((
      select jsonb_agg(row_to_json(f)::jsonb order by f.name nulls last)
      from (
        select p.profile_id as id, x.name,
          (select array_agg((
            select count(*) from public.app_sales_people q
            where q.archived_at is null and q.profile_id is not distinct from p.profile_id
              and q.furthest >= rung
              and (since is null or (q.created_at at time zone zone)::date >= since)
          ) order by rung) from generate_series(1, 9) rung) as reached
        from public.app_sales_people p
        left join public.app_sales_profiles x on x.id = p.profile_id
        where p.archived_at is null
          and (since is null or (p.created_at at time zone zone)::date >= since)
        group by p.profile_id, x.name
      ) f
    ), '[]'::jsonb),
    'meetings', (
      select jsonb_build_object(
        'booked', count(*) filter (where since is null or (m.created_at at time zone zone)::date >= since),
        'held', count(*) filter (where m.status = 'done' and (since is null or (m.starts_at at time zone zone)::date >= since)),
        'noShow', count(*) filter (where m.status = 'no_show' and (since is null or (m.starts_at at time zone zone)::date >= since)),
        'upcoming', count(*) filter (where m.status = 'booked' and m.ends_at > now()),
        'notesDue', count(*) filter (where m.status = 'booked' and m.ends_at <= now())
      )
      from public.app_sales_meetings m
      join public.app_sales_people p on p.id = m.person_id and p.archived_at is null
    ),
    'weeks', (
      select jsonb_agg(jsonb_build_object(
        'startsOn', w.monday,
        'held', (
          select count(*) from public.app_sales_meetings m
          join public.app_sales_people p on p.id = m.person_id and p.archived_at is null
          where m.status = 'done' and (m.starts_at at time zone zone)::date between w.monday and w.monday + 6
        ),
        'noShow', (
          select count(*) from public.app_sales_meetings m
          join public.app_sales_people p on p.id = m.person_id and p.archived_at is null
          where m.status = 'no_show' and (m.starts_at at time zone zone)::date between w.monday and w.monday + 6
        )
      ) order by w.monday)
      from (
        select (date_trunc('week', today::timestamp)::date - 7 * back) as monday from generate_series(0, 7) back
      ) w
    ),
    'proposals', (
      select count(*) from public.app_sales_people p
      where p.archived_at is null and p.proposal_sent_on is not null and (since is null or p.proposal_sent_on >= since)
    ),
    'wins', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'fullName', p.full_name, 'company', p.company, 'service', p.won_service,
        'value', p.won_value, 'currency', p.won_currency, 'wonOn', p.won_on,
        'profile', (select x.name from public.app_sales_profiles x where x.id = p.profile_id)
      ) order by p.won_on desc)
      from public.app_sales_people p
      where p.archived_at is null and p.stage = 'won' and (since is null or p.won_on >= since)
    ), '[]'::jsonb),
    'overdueSteps', (
      select count(*) from public.app_sales_steps s
      join public.app_sales_people p on p.id = s.person_id and p.archived_at is null
      where s.done_at is null and s.archived_at is null and s.due_on < today
    )
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- People
-- ---------------------------------------------------------------------------

-- Saves only the keys that are in the payload.
create or replace function private.sales_save_person(target uuid, payload jsonb)
returns public.app_sales_people
language plpgsql
set search_path = ''
as $$
declare
  saved public.app_sales_people;
  twin uuid;
  key text := private.linkedin_key(payload ->> 'linkedinUrl');
begin
  if key is not null then
    select p.id into twin from public.app_sales_people p
    where p.linkedin_key = key and p.id is distinct from target and p.archived_at is null;
    if twin is not null then
      raise exception 'person_exists:%', twin using errcode = 'P0001';
    end if;
  end if;

  if target is null then
    -- Someone removed earlier comes back with their old history.
    select p.id into target from public.app_sales_people p where p.linkedin_key = key and p.archived_at is not null;
    if target is not null then
      update public.app_sales_people set archived_at = null, stage = 'sourced' where id = target;
    else
      insert into public.app_sales_people (full_name, linkedin_url, owner_id, created_by)
      values (btrim(payload ->> 'fullName'), payload ->> 'linkedinUrl', (select auth.uid()), (select auth.uid()))
      returning id into target;
    end if;
    perform private.sales_log(target, 'added', 'Added by ' || private.actor_name());
  end if;

  update public.app_sales_people p
  set full_name = case when payload ? 'fullName' then btrim(payload ->> 'fullName') else p.full_name end,
      linkedin_url = case when payload ? 'linkedinUrl' then payload ->> 'linkedinUrl' else p.linkedin_url end,
      chat_url = case when payload ? 'chatUrl' then nullif(payload ->> 'chatUrl', '') else p.chat_url end,
      company = case when payload ? 'company' then btrim(payload ->> 'company') else p.company end,
      role_kind = case when payload ? 'roleKind' then nullif(payload ->> 'roleKind', '') else p.role_kind end,
      job_title = case when payload ? 'jobTitle' then btrim(payload ->> 'jobTitle') else p.job_title end,
      email = case when payload ? 'email' then lower(nullif(btrim(payload ->> 'email'), '')) else p.email end,
      phone = case when payload ? 'phone' then nullif(btrim(payload ->> 'phone'), '') else p.phone end,
      location = case when payload ? 'location' then btrim(payload ->> 'location') else p.location end,
      timezone = case when payload ? 'timezone' then nullif(payload ->> 'timezone', '') else p.timezone end,
      background = case when payload ? 'background' then btrim(payload ->> 'background') else p.background end,
      reason = case when payload ? 'reason' then btrim(payload ->> 'reason') else p.reason end,
      reply_summary = case when payload ? 'replySummary' then btrim(payload ->> 'replySummary') else p.reply_summary end,
      offered = case when payload ? 'offered' then btrim(payload ->> 'offered') else p.offered end,
      profile_id = case when payload ? 'profileId' then nullif(payload ->> 'profileId', '')::uuid else p.profile_id end,
      campaign_id = case when payload ? 'campaignId' then nullif(payload ->> 'campaignId', '')::uuid else p.campaign_id end
  where p.id = target and p.archived_at is null
  returning * into saved;

  if saved.id is null then
    raise exception 'This person is no longer here.' using errcode = 'P0001';
  end if;
  return saved;
end;
$$;

create or replace function public.app_sales_save_person(target uuid, payload jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  before public.app_sales_people;
  saved public.app_sales_people;
begin
  perform private.require_sales();
  select * into before from public.app_sales_people p where p.id = target for update;
  saved := private.sales_save_person(target, payload);
  if target is not null and private.sales_context(before) is distinct from private.sales_context(saved) then
    perform private.sales_log(saved.id, 'context', 'Context updated');
  end if;
  return saved.id;
end;
$$;

create or replace function public.app_sales_set_temperature(target uuid, value text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_sales();
  update public.app_sales_people p set temperature = value
  where p.id = target and p.archived_at is null and p.temperature <> value;
  if found then
    perform private.sales_log(target, 'temperature', 'Marked ' || value);
  end if;
end;
$$;

create or replace function public.app_sales_set_owner(target uuid, new_owner uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_sales();
  if not private.in_sales(new_owner) then
    raise exception 'That person does not have access to Sales.' using errcode = 'P0001';
  end if;
  update public.app_sales_people p set owner_id = new_owner
  where p.id = target and p.archived_at is null and p.owner_id is distinct from new_owner;
  if found then
    perform private.sales_log(target, 'owner', 'Owner is now ' || private.sales_name(new_owner));
  end if;
end;
$$;

create or replace function public.app_sales_remove_person(target uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_sales('setup');
  if private.sales_upcoming(target) then
    raise exception 'Cancel the upcoming call first.' using errcode = 'P0001';
  end if;
  update public.app_sales_people p set archived_at = now() where p.id = target and p.archived_at is null;
end;
$$;

create or replace function public.app_sales_add_note(target uuid, body text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_sales();
  if coalesce(btrim(body), '') = '' then
    raise exception 'Write the note first.' using errcode = 'P0001';
  end if;
  perform private.sales_log(target, 'note', 'Note by ' || private.actor_name(), body);
end;
$$;

-- A message we sent moves the lead to Messaged. One we got moves it to Replied.
create or replace function public.app_sales_log_message(target uuid, direction text, body text, on_date date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.app_sales_people;
  early boolean;
  number integer;
begin
  perform private.require_sales();
  select * into p from public.app_sales_people x where x.id = target and x.archived_at is null for update;
  if p.id is null then
    raise exception 'This person is no longer here.' using errcode = 'P0001';
  end if;
  if on_date is null or on_date > private.sales_today() then
    raise exception 'Pick today or an earlier date.' using errcode = 'P0001';
  end if;
  early := private.sales_rank(p.stage) between 1 and 4 or p.stage = 'nurture';

  if direction = 'sent' then
    number := p.message_number + 1;
    update public.app_sales_people x
    set message_number = case when early then number else x.message_number end,
        last_message_on = greatest(x.last_message_on, on_date),
        stage = case when early and x.stage <> 'nurture' then 'messaged' else x.stage end,
        next_message_on = case when early and x.stage <> 'nurture' then private.sales_next_message(on_date, number) end
    where x.id = target;
    perform private.sales_log(target, 'message_sent',
      case when early then 'Message ' || number || ' sent' else 'Message sent' end, body);
  else
    if coalesce(btrim(body), '') = '' then
      raise exception 'Write what they replied.' using errcode = 'P0001';
    end if;
    update public.app_sales_people x
    set reply_summary = left(case when x.reply_summary = '' then btrim(body) else x.reply_summary || E'\n' || btrim(body) end, 8000),
        replied_on = coalesce(x.replied_on, on_date),
        stage = case when early then 'replied' else x.stage end
    where x.id = target;
    perform private.sales_log(target, 'message_received', 'Reply logged by ' || private.actor_name(), body);
  end if;

  if early and p.stage <> 'nurture' and p.stage <> (case when direction = 'sent' then 'messaged' else 'replied' end) then
    perform private.sales_log(target, 'stage',
      'Moved from ' || private.sales_stage_label(p.stage) || ' to ' || case when direction = 'sent' then 'Messaged' else 'Replied' end);
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- The pipeline
-- ---------------------------------------------------------------------------

create or replace function private.sales_move(target uuid, to_stage text, fields jsonb)
returns void
language plpgsql
set search_path = ''
as $$
declare
  p public.app_sales_people;
  today date := private.sales_today();
  given date := nullif(fields ->> 'date', '')::date;
  blocked text;
begin
  select * into p from public.app_sales_people x where x.id = target and x.archived_at is null for update;
  if p.id is null then
    raise exception 'This person is no longer here.' using errcode = 'P0001';
  end if;
  if private.sales_rank(to_stage) = 0 and to_stage not in ('lost', 'nurture') then
    raise exception 'That stage does not exist.' using errcode = 'P0001';
  end if;
  if to_stage <> 'nurture' and given > today then
    raise exception 'Pick today or an earlier date.' using errcode = 'P0001';
  end if;

  if to_stage <> 'meeting_booked' and private.sales_rank(to_stage) < 7 and private.sales_upcoming(target) then
    raise exception 'A call is booked. Cancel it first.' using errcode = 'P0001';
  end if;

  if to_stage = 'request_sent' then
    p.request_sent_on := coalesce(given, p.request_sent_on);
    if p.request_sent_on is null then raise exception 'Add the date the request was sent.' using errcode = 'P0001'; end if;

  elsif to_stage = 'connected' then
    p.connected_on := coalesce(given, p.connected_on);
    if p.connected_on is null then raise exception 'Add the date they accepted.' using errcode = 'P0001'; end if;

  elsif to_stage = 'messaged' then
    p.message_number := coalesce(nullif(fields ->> 'messageNumber', '')::integer, p.message_number);
    if p.message_number < 1 then raise exception 'Add the message number.' using errcode = 'P0001'; end if;
    p.last_message_on := coalesce(given, p.last_message_on, today);
    p.next_message_on := private.sales_next_message(p.last_message_on, p.message_number);

  elsif to_stage = 'replied' then
    p.reply_summary := coalesce(nullif(btrim(fields ->> 'replySummary'), ''), p.reply_summary);
    if p.reply_summary = '' then raise exception 'Add what they replied.' using errcode = 'P0001'; end if;
    p.replied_on := coalesce(p.replied_on, today);

  elsif to_stage = 'meeting_booked' then
    if not private.sales_upcoming(target) then
      raise exception 'Book the call on the calendar. The lead moves here by itself.' using errcode = 'P0001';
    end if;

  elsif to_stage in ('meeting_done', 'proposal_sent', 'won') then
    blocked := private.sales_open_call(target);
    if blocked is not null then raise exception '%', blocked using errcode = 'P0001'; end if;

    if to_stage = 'proposal_sent' then
      p.proposal_url := coalesce(nullif(btrim(fields ->> 'proposalUrl'), ''), p.proposal_url);
      if p.proposal_url is null then raise exception 'Add the proposal link.' using errcode = 'P0001'; end if;
      p.proposal_sent_on := coalesce(p.proposal_sent_on, today);
    elsif to_stage = 'won' then
      p.won_service := coalesce(nullif(btrim(fields ->> 'service'), ''), p.won_service);
      p.won_value := coalesce(nullif(fields ->> 'value', '')::numeric, p.won_value);
      p.won_currency := coalesce(nullif(fields ->> 'currency', ''), p.won_currency, 'USD');
      if p.won_service is null or coalesce(p.won_value, 0) <= 0 then
        raise exception 'Add the service and the value.' using errcode = 'P0001';
      end if;
      p.won_on := coalesce(given, p.won_on, today);
    end if;

  elsif to_stage = 'lost' then
    p.lost_reason := nullif(btrim(fields ->> 'reason'), '');
    if p.lost_reason is null then raise exception 'Add the reason.' using errcode = 'P0001'; end if;
    p.lost_on := today;

  elsif to_stage = 'nurture' then
    p.revisit_on := given;
    if given is null or given <= today then raise exception 'Pick a revisit date after today.' using errcode = 'P0001'; end if;
  end if;

  update public.app_sales_people x
  set stage = to_stage,
      -- Going back by hand is a correction, so the funnel forgets the later stages.
      furthest = case
        when private.sales_rank(to_stage) between 1 and private.sales_rank(p.stage) - 1 then private.sales_rank(to_stage)
        else x.furthest end,
      request_sent_on = p.request_sent_on, connected_on = p.connected_on,
      message_number = p.message_number, last_message_on = p.last_message_on,
      next_message_on = p.next_message_on, reply_summary = p.reply_summary,
      replied_on = p.replied_on, proposal_url = p.proposal_url, proposal_sent_on = p.proposal_sent_on,
      won_service = p.won_service, won_value = p.won_value, won_currency = p.won_currency, won_on = p.won_on,
      lost_reason = p.lost_reason, lost_on = p.lost_on, revisit_on = p.revisit_on
  where x.id = target;

  if p.stage <> to_stage then
    perform private.sales_log(target, 'stage',
      'Moved from ' || private.sales_stage_label(p.stage) || ' to ' || private.sales_stage_label(to_stage),
      case to_stage
        when 'lost' then p.lost_reason
        when 'nurture' then 'Revisit on ' || to_char(p.revisit_on, 'DD Mon YYYY')
        when 'proposal_sent' then p.proposal_url
        when 'won' then p.won_service || ', ' || p.won_currency || ' ' || to_char(p.won_value, 'FM999,999,999,990')
      end);
  end if;
end;
$$;

create or replace function public.app_sales_move(target uuid, to_stage text, fields jsonb default '{}'::jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_sales();
  perform private.sales_move(target, to_stage, fields);
end;
$$;

-- Returns how many changed and the first reason something did not.
create or replace function public.app_sales_bulk(targets uuid[], change jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  target uuid;
  changed integer := 0;
  failed integer := 0;
  problem text;
begin
  perform private.require_sales();
  if change ->> 'kind' = 'remove' then perform private.require_sales('setup'); end if;

  foreach target in array targets[1:1000] loop
    begin
      case change ->> 'kind'
        when 'stage' then
          perform private.sales_move(target, change ->> 'value', coalesce(change -> 'fields', '{}'::jsonb));
        when 'temperature' then perform public.app_sales_set_temperature(target, change ->> 'value');
        when 'owner' then perform public.app_sales_set_owner(target, (change ->> 'value')::uuid);
        when 'profile' then
          update public.app_sales_people set profile_id = nullif(change ->> 'value', '')::uuid where id = target;
        when 'campaign' then
          update public.app_sales_people set campaign_id = nullif(change ->> 'value', '')::uuid where id = target;
        when 'remove' then perform public.app_sales_remove_person(target);
      end case;
      changed := changed + 1;
    exception when raise_exception then
      failed := failed + 1;
      problem := coalesce(problem, sqlerrm);
    end;
  end loop;
  return jsonb_build_object('changed', changed, 'failed', failed, 'problem', problem);
end;
$$;

-- ---------------------------------------------------------------------------
-- Meetings
-- ---------------------------------------------------------------------------

create or replace function private.sales_check_slot(slot_start timestamptz, slot_end timestamptz, except_id uuid default null)
returns void
language plpgsql
set search_path = ''
as $$
begin
  -- The same lock /book takes, so the two never race for one slot.
  perform pg_advisory_xact_lock(hashtext('app_meetings'));
  if slot_start <= now() then
    raise exception 'That time has passed. Pick another one.' using errcode = 'P0001';
  end if;
  if not private.sales_slot_free(slot_start, slot_end, except_id) then
    raise exception 'That time was just taken. Pick another one.' using errcode = 'P0001';
  end if;
end;
$$;

create or replace function private.sales_tell(recipients uuid[], event_kind text, title text, body text, href text)
returns void
language sql
set search_path = ''
as $$
  select private.deliver_notification(
    array(select r from unnest(recipients) r where private.in_sales(r)),
    event_kind, left(title, 160), body, href
  );
$$;

create or replace function public.app_sales_book(target uuid, person jsonb, slot_start timestamptz, slot_end timestamptz)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.app_sales_people;
  m public.app_sales_meetings;
  missing text;
begin
  perform private.require_sales();
  perform private.sales_check_slot(slot_start, slot_end);

  p := private.sales_save_person(target, person);
  missing := private.sales_missing(p);
  if missing is not null then
    raise exception 'Add the context first: %.', missing using errcode = 'P0001';
  end if;
  if private.sales_upcoming(p.id) then
    raise exception '% already has a call booked. Reschedule that one.', p.full_name using errcode = 'P0001';
  end if;

  insert into public.app_sales_meetings (person_id, starts_at, ends_at, host_id, booked_by, context)
  select p.id, slot_start, slot_end, s.host_id, (select auth.uid()), private.sales_context(p)
  from public.app_sales_settings s where s.id
  returning * into m;

  if private.sales_rank(p.stage) < 6 then
    update public.app_sales_people set stage = 'meeting_booked' where id = p.id;
  end if;

  perform private.sales_log(p.id, 'meeting', 'Call booked for ' || private.sales_day(slot_start) || ', context added', null, m.id);
  perform private.sales_tell(array[m.host_id], 'sales_meeting', 'Call booked with ' || p.full_name,
    private.sales_day(slot_start), '/sales/meetings/' || m.id);
  return private.sales_meeting_json(m);
end;
$$;

create or replace function private.sales_booked_meeting(target uuid)
returns public.app_sales_meetings
language plpgsql
set search_path = ''
as $$
declare
  m public.app_sales_meetings;
begin
  select * into m from public.app_sales_meetings x where x.id = target for update;
  if m.id is null or m.status <> 'booked' then
    raise exception 'This call can no longer be changed.' using errcode = 'P0001';
  end if;
  return m;
end;
$$;

-- by_google is set when the event was moved or deleted in Google Calendar itself.
create or replace function private.sales_reschedule(target uuid, slot_start timestamptz, slot_end timestamptz, reason text, by_google boolean)
returns public.app_sales_meetings
language plpgsql
set search_path = ''
as $$
declare
  m public.app_sales_meetings := private.sales_booked_meeting(target);
  name text;
begin
  update public.app_sales_meetings x
  set starts_at = slot_start, ends_at = slot_end, scheduled_at = now(), reminded_at = null, notes_reminded_at = null
  where x.id = target returning * into m;
  select p.full_name into name from public.app_sales_people p where p.id = m.person_id;
  perform private.sales_log(m.person_id, 'meeting',
    'Call moved to ' || private.sales_day(slot_start) || case when by_google then ' in Google Calendar' else '' end, reason, m.id);
  perform private.sales_tell(array[m.host_id, m.booked_by], 'sales_meeting', 'Call with ' || name || ' moved',
    private.sales_day(slot_start), '/sales/meetings/' || m.id);
  return m;
end;
$$;

create or replace function private.sales_drop(target uuid, new_status text, title text, reason text)
returns public.app_sales_meetings
language plpgsql
set search_path = ''
as $$
declare
  m public.app_sales_meetings := private.sales_booked_meeting(target);
  name text;
begin
  update public.app_sales_meetings x set status = new_status, cancel_reason = nullif(btrim(reason), '')
  where x.id = target returning * into m;
  update public.app_sales_people p set stage = 'replied'
  where p.id = m.person_id and p.stage = 'meeting_booked' and not private.sales_upcoming(p.id)
  returning p.full_name into name;
  select p.full_name into name from public.app_sales_people p where p.id = m.person_id;
  perform private.sales_log(m.person_id, 'meeting', title, reason, m.id);
  perform private.sales_tell(array[m.host_id, m.booked_by], 'sales_meeting',
    case new_status when 'no_show' then name || ' did not show up' else 'Call with ' || name || ' cancelled' end,
    private.sales_day(m.starts_at), '/sales/people/' || m.person_id);
  return m;
end;
$$;

create or replace function public.app_sales_reschedule(target uuid, slot_start timestamptz, slot_end timestamptz, reason text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_sales();
  perform private.sales_check_slot(slot_start, slot_end, target);
  return private.sales_meeting_json(private.sales_reschedule(target, slot_start, slot_end, reason, false));
end;
$$;

create or replace function public.app_sales_cancel(target uuid, reason text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_sales();
  return private.sales_meeting_json(private.sales_drop(target, 'cancelled', 'Call cancelled', reason));
end;
$$;

create or replace function public.app_sales_no_show(target uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_sales();
  if exists (select 1 from public.app_sales_meetings m where m.id = target and m.starts_at > now()) then
    raise exception 'The call has not started yet.' using errcode = 'P0001';
  end if;
  perform private.sales_drop(target, 'no_show', 'They did not show up', null);
end;
$$;

create or replace function public.app_sales_save_meeting(target uuid, notes text, outcome text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.app_sales_meetings;
  first_time boolean;
begin
  perform private.require_sales();
  select * into m from public.app_sales_meetings x where x.id = target for update;
  if m.id is null or m.status = 'cancelled' then
    raise exception 'This call was cancelled.' using errcode = 'P0001';
  end if;
  if m.starts_at > now() then
    raise exception 'The call has not started yet.' using errcode = 'P0001';
  end if;
  if coalesce(btrim(notes), '') = '' then
    raise exception 'Add the meeting notes.' using errcode = 'P0001';
  end if;
  if outcome is null or outcome not in ('hot', 'warm', 'cold') then
    raise exception 'Pick how it went.' using errcode = 'P0001';
  end if;
  if not exists (
    select 1 from public.app_sales_steps s
    where s.meeting_id = target and s.archived_at is null and (s.side = 'theirs' or s.owner_id is not null)
  ) then
    raise exception 'Add at least one next step with an owner and a due date.' using errcode = 'P0001';
  end if;

  first_time := m.status <> 'done';
  update public.app_sales_meetings x
  set notes = btrim(app_sales_save_meeting.notes), outcome = app_sales_save_meeting.outcome,
      status = 'done', saved_at = now(), saved_by = (select auth.uid())
  where x.id = target;
  update public.app_sales_people p
  set temperature = app_sales_save_meeting.outcome,
      stage = case when private.sales_rank(p.stage) < 7 then 'meeting_done' else p.stage end
  where p.id = m.person_id;
  perform private.sales_log(m.person_id, 'meeting',
    case when first_time then 'Call finished, notes by ' else 'Call notes updated by ' end || private.actor_name(), notes, m.id);
end;
$$;

-- ---------------------------------------------------------------------------
-- Next steps and files
-- ---------------------------------------------------------------------------

create or replace function public.app_sales_save_step(
  target uuid, person_id uuid, meeting_id uuid, title text, side text, owner_id uuid, due_on date
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  name text;
  old_owner uuid;
begin
  perform private.require_sales();
  if coalesce(btrim(title), '') = '' then raise exception 'Write what has to happen.' using errcode = 'P0001'; end if;
  if due_on is null then raise exception 'Pick a due date.' using errcode = 'P0001'; end if;
  if side = 'ours' and (owner_id is null or not private.in_sales(owner_id)) then
    raise exception 'Pick who does it.' using errcode = 'P0001';
  end if;
  if side = 'theirs' then owner_id := null; end if;

  select p.full_name into name from public.app_sales_people p
  where p.id = app_sales_save_step.person_id and p.archived_at is null;
  if name is null then raise exception 'This person is no longer here.' using errcode = 'P0001'; end if;
  if meeting_id is not null and not exists (
    select 1 from public.app_sales_meetings m
    where m.id = app_sales_save_step.meeting_id and m.person_id = app_sales_save_step.person_id
  ) then
    meeting_id := null;
  end if;

  if target is null then
    insert into public.app_sales_steps (person_id, meeting_id, title, side, owner_id, due_on, created_by)
    values (person_id, meeting_id, btrim(title), side, owner_id, due_on, (select auth.uid()));
    perform private.sales_log(person_id, 'step', 'Next step added: ' || btrim(title),
      case when side = 'theirs' then 'Promised by them' else private.sales_name(owner_id) end || ', due ' || to_char(due_on, 'DD Mon YYYY'));
  else
    select s.owner_id into old_owner from public.app_sales_steps s where s.id = target;
    update public.app_sales_steps s
    set title = btrim(app_sales_save_step.title), side = app_sales_save_step.side,
        owner_id = app_sales_save_step.owner_id, due_on = app_sales_save_step.due_on
    where s.id = target and s.person_id = app_sales_save_step.person_id and s.archived_at is null;
  end if;

  if owner_id is not null and owner_id is distinct from old_owner then
    perform private.sales_tell(array[owner_id], 'sales_step', btrim(title),
      name || ', due ' || to_char(due_on, 'DD Mon'), '/sales/people/' || person_id);
  end if;
end;
$$;

create or replace function public.app_sales_tick_step(target uuid, done boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.app_sales_steps;
begin
  perform private.require_sales();
  update public.app_sales_steps x
  set done_at = case when done then now() end, done_by = case when done then (select auth.uid()) end
  where x.id = target and x.archived_at is null and (x.done_at is null) = done
  returning * into s;
  if s.id is not null then
    perform private.sales_log(s.person_id, 'step', case when done then 'Done: ' else 'Opened again: ' end || s.title);
  end if;
end;
$$;

create or replace function public.app_sales_remove_step(target uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.app_sales_steps;
begin
  perform private.require_sales();
  select * into s from public.app_sales_steps x where x.id = target and x.archived_at is null for update;
  if s.id is null then return; end if;
  if exists (select 1 from public.app_sales_meetings m where m.id = s.meeting_id and m.status = 'done')
    and not exists (
      select 1 from public.app_sales_steps x
      where x.meeting_id = s.meeting_id and x.id <> s.id and x.archived_at is null
    )
  then
    raise exception 'A finished call keeps at least one next step. Change this one or add another first.' using errcode = 'P0001';
  end if;
  update public.app_sales_steps x set archived_at = now() where x.id = target;
  perform private.sales_log(s.person_id, 'step', 'Next step removed: ' || s.title);
end;
$$;

create or replace function public.app_sales_add_file(person_id uuid, payload jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  path text := nullif(payload ->> 'path', '');
  meeting uuid := nullif(payload ->> 'meetingId', '')::uuid;
begin
  perform private.require_sales();
  if not exists (select 1 from public.app_sales_people p where p.id = app_sales_add_file.person_id and p.archived_at is null) then
    raise exception 'This person is no longer here.' using errcode = 'P0001';
  end if;
  if path is not null and (
    split_part(path, '/', 1) <> person_id::text
    or not exists (select 1 from storage.objects o where o.bucket_id = 'app-sales-files' and o.name = path)
  ) then
    raise exception 'The file did not upload. Try again.' using errcode = 'P0001';
  end if;
  if meeting is not null and not exists (
    select 1 from public.app_sales_meetings m where m.id = meeting and m.person_id = app_sales_add_file.person_id
  ) then
    meeting := null;
  end if;

  insert into public.app_sales_files
    (person_id, meeting_id, direction, name, url, storage_path, mime_type, size_bytes, added_by)
  values (
    person_id, meeting, payload ->> 'direction', btrim(payload ->> 'name'),
    nullif(payload ->> 'url', ''), path, nullif(payload ->> 'mimeType', ''),
    nullif(payload ->> 'sizeBytes', '')::bigint, (select auth.uid())
  );
  perform private.sales_log(person_id, 'file',
    case payload ->> 'direction' when 'sent' then 'File sent: ' else 'File received: ' end || btrim(payload ->> 'name'));
end;
$$;

create or replace function public.app_sales_remove_file(target uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  f public.app_sales_files;
begin
  perform private.require_sales();
  update public.app_sales_files x set archived_at = now()
  where x.id = target and x.archived_at is null returning * into f;
  if f.id is not null then
    perform private.sales_log(f.person_id, 'file', 'File removed: ' || f.name);
  end if;
end;
$$;

create or replace function public.app_sales_file_path(target uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_sales();
  return (select f.storage_path from public.app_sales_files f where f.id = target and f.archived_at is null);
end;
$$;

-- ---------------------------------------------------------------------------
-- Import
-- ---------------------------------------------------------------------------

-- Which of these LinkedIn links already have a page.
create or replace function public.app_sales_known(urls text[])
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_sales('setup');
  return coalesce((
    select jsonb_agg(distinct url)
    from unnest(urls) url
    join public.app_sales_people p on p.linkedin_key = private.linkedin_key(url) and p.archived_at is null
  ), '[]'::jsonb);
end;
$$;

create or replace function public.app_sales_import(batch uuid, file_name text, defaults jsonb, people jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  lead_owner uuid := coalesce(nullif(defaults ->> 'ownerId', '')::uuid, me);
  added_now integer;
  given integer := jsonb_array_length(people);
begin
  perform private.require_sales('setup');
  if given > 1000 then raise exception 'Too many rows in one go.' using errcode = 'P0001'; end if;
  if not private.in_sales(lead_owner) then lead_owner := me; end if;

  insert into public.app_sales_imports (id, file_name, created_by)
  values (batch, left(file_name, 200), me)
  on conflict (id) do nothing;

  with rows as (
    select distinct on (private.linkedin_key(r ->> 'linkedinUrl')) r
    from jsonb_array_elements(people) r
    where private.linkedin_key(r ->> 'linkedinUrl') is not null
  ), saved as (
    insert into public.app_sales_people as p (
      full_name, linkedin_url, company, role_kind, job_title, email, phone, location, background,
      profile_id, campaign_id, owner_id, import_id, created_by
    )
    select
      left(btrim(r ->> 'fullName'), 160), r ->> 'linkedinUrl',
      left(coalesce(r ->> 'company', ''), 200), nullif(r ->> 'roleKind', ''),
      left(coalesce(r ->> 'jobTitle', ''), 200), nullif(r ->> 'email', ''),
      left(nullif(r ->> 'phone', ''), 40), left(coalesce(r ->> 'location', ''), 200),
      left(coalesce(r ->> 'background', ''), 8000),
      nullif(defaults ->> 'profileId', '')::uuid, nullif(defaults ->> 'campaignId', '')::uuid,
      lead_owner, batch, me
    from rows
    on conflict (linkedin_key) do update
      set archived_at = null, stage = 'sourced', import_id = excluded.import_id
      where p.archived_at is not null
    returning p.id
  ), logged as (
    insert into public.app_sales_events (person_id, kind, title, actor_id)
    select saved.id, 'added', 'Imported from CSV', me from saved
    returning 1
  )
  select count(*) into added_now from logged;

  update public.app_sales_imports i
  set added = i.added + added_now, skipped = i.skipped + given - added_now
  where i.id = batch;
  return jsonb_build_object('added', added_now, 'skipped', given - added_now);
end;
$$;

create or replace function public.app_sales_imports()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_sales('setup');
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', i.id, 'fileName', i.file_name, 'added', i.added, 'skipped', i.skipped,
      'by', private.sales_name(i.created_by), 'createdAt', i.created_at
    ) order by i.created_at desc)
    from (select * from public.app_sales_imports order by created_at desc limit 10) i
  ), '[]'::jsonb);
end;
$$;

-- ---------------------------------------------------------------------------
-- Setup
-- ---------------------------------------------------------------------------

create or replace function public.app_sales_save_settings(payload jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_sales('setup');
  if not private.in_sales((payload ->> 'hostId')::uuid) then
    raise exception 'Pick who takes the calls.' using errcode = 'P0001';
  end if;
  update public.app_sales_settings
  set host_id = (payload ->> 'hostId')::uuid,
      timezone = payload ->> 'timezone',
      day_from = payload ->> 'dayFrom',
      day_to = payload ->> 'dayTo',
      work_days = array(select jsonb_array_elements_text(payload -> 'workDays')::integer),
      call_minutes = (payload ->> 'callMinutes')::integer,
      remind_minutes = (payload ->> 'remindMinutes')::integer,
      digest_time = payload ->> 'digestTime',
      message_gap_days = (payload ->> 'messageGapDays')::integer,
      max_messages = (payload ->> 'maxMessages')::integer,
      updated_at = now()
  where id;
end;
$$;

create or replace function public.app_sales_save_profile(target uuid, payload jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_sales('setup');
  insert into public.app_sales_profiles (id, name, linkedin_url, region, industry, offer)
  values (
    coalesce(target, gen_random_uuid()), btrim(payload ->> 'name'), nullif(payload ->> 'linkedinUrl', ''),
    btrim(payload ->> 'region'), btrim(payload ->> 'industry'), btrim(payload ->> 'offer')
  )
  on conflict (id) do update
  set name = excluded.name, linkedin_url = excluded.linkedin_url, region = excluded.region,
      industry = excluded.industry, offer = excluded.offer;
end;
$$;

create or replace function public.app_sales_save_campaign(target uuid, payload jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_sales('setup');
  insert into public.app_sales_campaigns (id, name, profile_id)
  values (coalesce(target, gen_random_uuid()), btrim(payload ->> 'name'), nullif(payload ->> 'profileId', '')::uuid)
  on conflict (id) do update set name = excluded.name, profile_id = excluded.profile_id;
end;
$$;

create or replace function public.app_sales_archive_setup(what text, target uuid, archived boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_sales('setup');
  if what = 'profile' then
    update public.app_sales_profiles set archived_at = case when archived then now() end where id = target;
  else
    update public.app_sales_campaigns set archived_at = case when archived then now() end where id = target;
  end if;
end;
$$;

-- Only an owner gives people access.
create or replace function public.app_sales_team()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (select private.is_owner()) then
    raise exception 'Only an owner can change access.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', p.id, 'name', p.full_name, 'jobTitle', p.job_title, 'owner', p.role = 'owner',
      'use', p.role = 'owner' or p.sales_access,
      'setup', p.role = 'owner' or p.sales_setup,
      'review', p.role = 'owner' or p.sales_review
    ) order by (p.role = 'owner') desc, p.sales_access desc, p.full_name)
    from public.app_profiles p where p.is_active and p.archived_at is null
  ), '[]'::jsonb);
end;
$$;

create or replace function public.app_sales_set_access(target uuid, can_use boolean, can_setup boolean, can_review boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (select private.is_owner()) then
    raise exception 'Only an owner can change access.' using errcode = '42501';
  end if;
  update public.app_profiles p
  set sales_access = can_use, sales_setup = can_use and can_setup, sales_review = can_use and can_review
  where p.id = target and p.role <> 'owner';
end;
$$;

-- ---------------------------------------------------------------------------
-- Server only: Google Calendar and reminders
-- ---------------------------------------------------------------------------

create or replace function public.app_sales_google_secret()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'email', g.account_email, 'calendarId', g.calendar_id, 'ciphertext', g.ciphertext,
    'nonce', g.nonce, 'authTag', g.auth_tag, 'keyVersion', g.key_version
  ) from public.app_sales_google g where g.id;
$$;

create or replace function public.app_sales_google_save(payload jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.app_sales_google
    (id, account_email, ciphertext, nonce, auth_tag, key_version, connected_by, last_ok_at)
  values (
    true, payload ->> 'email', payload ->> 'ciphertext', payload ->> 'nonce', payload ->> 'authTag',
    (payload ->> 'keyVersion')::integer, (payload ->> 'connectedBy')::uuid, now()
  )
  on conflict (id) do update
  set account_email = excluded.account_email, ciphertext = excluded.ciphertext, nonce = excluded.nonce,
      auth_tag = excluded.auth_tag, key_version = excluded.key_version, connected_by = excluded.connected_by,
      connected_at = now(), last_ok_at = now(), last_error = null;
$$;

create or replace function public.app_sales_google_clear()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.app_sales_google where id;
$$;

create or replace function public.app_sales_google_health(problem text default null)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.app_sales_google
  set last_error = left(problem, 500), last_ok_at = case when problem is null then now() else last_ok_at end
  where id;
$$;

create or replace function public.app_sales_synced(target uuid, payload jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.app_sales_meetings m
  set sync_state = payload ->> 'state',
      sync_error = left(payload ->> 'error', 500),
      google_event_id = coalesce(payload ->> 'eventId', m.google_event_id),
      google_link = coalesce(payload ->> 'link', m.google_link),
      meet_url = coalesce(payload ->> 'meetUrl', m.meet_url)
  where m.id = target;
$$;

-- Upcoming calls, so the server can push missing ones and notice changes made in Google.
create or replace function public.app_sales_to_sync()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'timezone', (select s.timezone from public.app_sales_settings s where s.id),
    'calls', coalesce((
      select jsonb_agg(private.sales_meeting_json(m) order by m.starts_at)
      from public.app_sales_meetings m
      where m.status = 'booked' and m.ends_at > now()
    ), '[]'::jsonb)
  );
$$;

create or replace function public.app_sales_changed_in_google(target uuid, slot_start timestamptz, slot_end timestamptz)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if slot_start is null then
    perform private.sales_drop(target, 'cancelled', 'Call deleted in Google Calendar', null);
  else
    perform private.sales_reschedule(target, slot_start, slot_end, null, true);
  end if;
end;
$$;

-- Every row is marked as reminded in the same statement that reads it, so two runs never send twice.
create or replace function public.app_sales_reminders()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.app_sales_settings;
  today date;
  m public.app_sales_meetings;
  soon jsonb := '[]'::jsonb;
  notes jsonb := '[]'::jsonb;
  digest jsonb := '[]'::jsonb;
  who record;
  name text;
begin
  perform pg_advisory_xact_lock(hashtext('app_sales_reminders'));
  perform private.sales_wake();
  update public.app_sales_settings set jobs_ran_at = now() where id returning * into s;
  today := private.sales_today();

  for m in
    update public.app_sales_meetings x set reminded_at = now()
    where x.status = 'booked' and x.reminded_at is null
      and x.starts_at > now() and x.starts_at <= now() + make_interval(mins => s.remind_minutes)
      and x.starts_at - x.scheduled_at > make_interval(mins => s.remind_minutes)
    returning x.*
  loop
    select p.full_name into name from public.app_sales_people p where p.id = m.person_id;
    perform private.sales_tell(array[m.host_id, m.booked_by], 'sales_meeting_soon',
      'Call with ' || name || ' at ' || to_char(m.starts_at at time zone s.timezone, 'FMHH12:MI AM'),
      'Read the context before you join.', '/sales/meetings/' || m.id);
    soon := soon || jsonb_build_array(private.sales_meeting_json(m) || jsonb_build_object('hostId', m.host_id));
  end loop;

  for m in
    update public.app_sales_meetings x set notes_reminded_at = now()
    where x.status = 'booked' and x.ends_at <= now() - interval '15 minutes'
      and (x.notes_reminded_at is null or x.notes_reminded_at <= now() - interval '24 hours')
    returning x.*
  loop
    select p.full_name into name from public.app_sales_people p where p.id = m.person_id;
    perform private.sales_tell(array[m.host_id], 'sales_notes_due', 'Add notes for ' || name,
      'The call cannot be closed without notes and a next step.', '/sales/meetings/' || m.id);
    notes := notes || jsonb_build_array(private.sales_meeting_json(m) || jsonb_build_object('hostId', m.host_id));
  end loop;

  if s.digest_on is distinct from today and to_char(now() at time zone s.timezone, 'HH24:MI') >= s.digest_time then
    update public.app_sales_settings set digest_on = today where id;

    -- Due today goes to the step owner. Overdue, or promised by them, goes to the lead owner and the host too.
    for who in
      with due as (
        select st.*, p.owner_id as lead_owner, st.due_on < today as late
        from public.app_sales_steps st
        join public.app_sales_people p on p.id = st.person_id and p.archived_at is null
        where st.done_at is null and st.archived_at is null and st.due_on <= today
      ), told as (
        select d.id, r as profile_id, d.late, d.due_on
        from due d
        cross join lateral unnest(
          case when d.late or d.side = 'theirs' or d.owner_id is null
            then array[d.owner_id, d.lead_owner, s.host_id]
            else array[d.owner_id] end
        ) r
        where r is not null
        group by d.id, r, d.late, d.due_on
      ), messages as (
        select p.owner_id as profile_id, count(*) as total
        from public.app_sales_people p
        where p.archived_at is null and p.next_message_on <= today
        group by p.owner_id
      )
      select pr.id, coalesce(pr.display_name, pr.full_name) as name, coalesce(pr.email, u.email) as email,
        (select coalesce(jsonb_agg(private.sales_step_json(st) || jsonb_build_object('late', t.late) order by t.due_on), '[]'::jsonb)
          from told t join public.app_sales_steps st on st.id = t.id where t.profile_id = pr.id) as steps,
        (select count(*) from told t where t.profile_id = pr.id and t.late) as late,
        coalesce((select g.total from messages g where g.profile_id = pr.id), 0) as messages
      from public.app_profiles pr
      join auth.users u on u.id = pr.id
      where private.in_sales(pr.id)
        and (exists (select 1 from told t where t.profile_id = pr.id) or exists (select 1 from messages g where g.profile_id = pr.id))
    loop
      perform private.sales_tell(array[who.id], 'sales_follow_up',
        concat_ws(', ',
          case when jsonb_array_length(who.steps) > 0 then jsonb_array_length(who.steps) || ' follow-ups to do' end,
          case when who.late > 0 then who.late || ' overdue' end,
          case when who.messages > 0 then who.messages || ' messages to send' end),
        null, '/sales');
      digest := digest || jsonb_build_array(jsonb_build_object(
        'name', who.name, 'email', who.email, 'steps', who.steps, 'late', who.late, 'messages', who.messages));
    end loop;
  end if;

  return jsonb_build_object('soon', soon, 'notes', notes, 'digest', digest, 'timezone', s.timezone);
end;
$$;

create or replace function public.app_sales_email(target uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(p.email, u.email)
  from public.app_profiles p join auth.users u on u.id = p.id
  where p.id = target and p.is_active and p.archived_at is null;
$$;

-- ---------------------------------------------------------------------------
-- Who may call what
-- ---------------------------------------------------------------------------

do $$
declare
  fn regprocedure;
  server_only text[] := array[
    'app_sales_google_secret', 'app_sales_google_save', 'app_sales_google_clear', 'app_sales_google_health',
    'app_sales_synced', 'app_sales_to_sync', 'app_sales_changed_in_google', 'app_sales_reminders', 'app_sales_email'
  ];
begin
  for fn in
    select p.oid::regprocedure from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname like 'app\_sales\_%'
  loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', fn);
    if (select p.proname from pg_proc p where p.oid = fn) = any (server_only) then
      execute format('grant execute on function %s to service_role', fn);
    else
      execute format('grant execute on function %s to authenticated', fn);
    end if;
  end loop;

  for fn in
    select p.oid::regprocedure from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private'
      and (p.proname like 'sales\_%' or p.proname in ('in_sales', 'require_sales', 'linkedin_key', 'app_meeting_avoids_sales'))
  loop
    execute format('revoke all on function %s from public, anon, authenticated', fn);
  end loop;
end $$;

revoke all on function private.can_sell() from public, anon;
grant execute on function private.can_sell() to authenticated;
