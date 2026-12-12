-- Our own meeting calendar for /book, run from /super-admin.
-- Every table is closed to anon and authenticated. The server reads and writes
-- through the functions at the bottom, which only service_role can call.

create schema if not exists private;

create table if not exists public.app_booking_settings (
  id boolean primary key default true check (id),
  host_name text not null default 'Ghulam'
    check (char_length(host_name) between 1 and 80),
  host_title text not null default 'Co-founder & CEO'
    check (char_length(host_title) <= 120),
  notify_emails text[] not null default array['contact@gammadevelopers.com'],
  meeting_title text not null default 'Intro call'
    check (char_length(meeting_title) between 1 and 120),
  meeting_url text check (meeting_url is null or meeting_url ~ '^https://'),
  duration_minutes integer not null default 30
    check (duration_minutes between 10 and 240),
  step_minutes integer not null default 30
    check (step_minutes between 5 and 240),
  buffer_minutes integer not null default 0
    check (buffer_minutes between 0 and 240),
  -- weekly_hours and days_off are read in this time zone.
  timezone text not null default 'Asia/Karachi',
  -- {"1": [["14:00","23:00"]]}. 0 is Sunday. An end at or before its start runs past midnight.
  weekly_hours jsonb not null default
    '{"1":[["14:00","23:00"]],"2":[["14:00","23:00"]],"3":[["14:00","23:00"]],"4":[["14:00","23:00"]],"5":[["14:00","23:00"]]}'::jsonb
    check (jsonb_typeof(weekly_hours) = 'object'),
  days_off date[] not null default '{}',
  min_notice_hours integer not null default 4
    check (min_notice_hours between 0 and 336),
  max_days_ahead integer not null default 45
    check (max_days_ahead between 1 and 180),
  reminder_time text not null default '08:30'
    check (reminder_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  is_accepting boolean not null default true,
  reminders_ran_at timestamptz,
  updated_at timestamptz not null default now()
);

insert into public.app_booking_settings (id) values (true)
on conflict (id) do nothing;

create table if not exists public.app_booking_blocks (
  id uuid primary key default gen_random_uuid(),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  label text not null default '' check (char_length(label) <= 120),
  check (ends_at > starts_at)
);

create table if not exists public.app_booking_questions (
  id uuid primary key default gen_random_uuid(),
  position integer not null,
  kind text not null check (kind in (
    'short_text', 'long_text', 'email', 'phone', 'number', 'url',
    'dropdown', 'single_choice', 'multi_choice', 'yes_no'
  )),
  label text not null check (char_length(label) between 1 and 200),
  hint text not null default '' check (char_length(hint) <= 300),
  placeholder text not null default '' check (char_length(placeholder) <= 120),
  options text[] not null default '{}',
  required boolean not null default false,
  visible boolean not null default true,
  -- The name and email questions. Bookings cannot work without them.
  core text unique check (core in ('name', 'email')),
  check (core is null or (required and visible))
);

insert into public.app_booking_questions
  (position, kind, label, hint, placeholder, options, required, core)
select * from (values
  (1, 'short_text', 'Your name', '', 'Sara Malik', '{}'::text[], true, 'name'),
  (2, 'email', 'Work email', 'The invite and reminder go here.', 'sara@company.com', '{}'::text[], true, 'email'),
  (3, 'short_text', 'Company', '', 'Company name', '{}'::text[], true, null),
  (4, 'phone', 'Phone number', '', '+971 50 123 4567', '{}'::text[], false, null),
  (5, 'dropdown', 'How big is your team?', '', '', array['Just me', '2 to 10', '11 to 50', '51 to 200', 'More than 200'], true, null),
  (6, 'long_text', 'What would you like to fix or build?', '', 'A sentence or two is plenty.', '{}'::text[], true, null)
) as seed
where not exists (select 1 from public.app_booking_questions);

create table if not exists public.app_meetings (
  id uuid primary key default gen_random_uuid(),
  -- The secret in the reschedule link.
  manage_token uuid not null unique default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  email text not null
    check (email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' and char_length(email) <= 254),
  guest_timezone text not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'booked'
    check (status in ('booked', 'cancelled', 'no_show')),
  answers jsonb not null default '[]'::jsonb
    check (jsonb_typeof(answers) = 'array'),
  -- Goes up on every change so calendar apps replace the old invite.
  sequence integer not null default 0,
  created_at timestamptz not null default now(),
  scheduled_at timestamptz not null default now(),
  reminded_at timestamptz,
  cancelled_at timestamptz,
  cancelled_by text check (cancelled_by in ('guest', 'host')),
  cancel_reason text check (char_length(cancel_reason) <= 1000),
  host_note text check (char_length(host_note) <= 4000),
  ip_hash text,
  check (ends_at > starts_at),
  constraint app_meetings_no_overlap
    exclude using gist (tstzrange(starts_at, ends_at) with &&)
    where (status = 'booked')
);

create index if not exists app_meetings_starts_idx
  on public.app_meetings (starts_at desc);
create index if not exists app_meetings_reminder_idx
  on public.app_meetings (starts_at)
  where status = 'booked' and reminded_at is null;

create table if not exists public.app_meeting_events (
  id bigint generated always as identity primary key,
  meeting_id uuid not null references public.app_meetings(id) on delete cascade,
  kind text not null
    check (kind in ('booked', 'moved', 'cancelled', 'no_show', 'reopened')),
  actor text not null check (actor in ('guest', 'host')),
  from_starts_at timestamptz,
  to_starts_at timestamptz,
  reason text,
  created_at timestamptz not null default now()
);

create index if not exists app_meeting_events_meeting_idx
  on public.app_meeting_events (meeting_id, id);

create table if not exists public.app_meeting_emails (
  id bigint generated always as identity primary key,
  meeting_id uuid not null references public.app_meetings(id) on delete cascade,
  kind text not null
    check (kind in ('booked', 'moved', 'cancelled', 'reminder')),
  audience text not null check (audience in ('guest', 'host')),
  recipients text[] not null,
  status text not null check (status in ('sent', 'failed', 'not_configured')),
  detail text,
  created_at timestamptz not null default now()
);

create index if not exists app_meeting_emails_meeting_idx
  on public.app_meeting_emails (meeting_id, id);

alter table public.app_booking_settings enable row level security;
alter table public.app_booking_blocks enable row level security;
alter table public.app_booking_questions enable row level security;
alter table public.app_meetings enable row level security;
alter table public.app_meeting_events enable row level security;
alter table public.app_meeting_emails enable row level security;

revoke all on table
  public.app_booking_settings, public.app_booking_blocks,
  public.app_booking_questions, public.app_meetings,
  public.app_meeting_events, public.app_meeting_emails
from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create or replace function private.app_meeting_json(m public.app_meetings)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', m.id,
    'token', m.manage_token,
    'name', m.name,
    'email', m.email,
    'timezone', m.guest_timezone,
    'startsAt', m.starts_at,
    'endsAt', m.ends_at,
    'status', m.status,
    'answers', m.answers,
    'sequence', m.sequence,
    'createdAt', m.created_at,
    'scheduledAt', m.scheduled_at,
    'remindedAt', m.reminded_at,
    'cancelledAt', m.cancelled_at,
    'cancelledBy', m.cancelled_by,
    'cancelReason', m.cancel_reason,
    'hostNote', m.host_note,
    'mailIssue', exists (
      select 1
      from (
        select distinct on (e.kind, e.audience) e.status
        from public.app_meeting_emails e
        where e.meeting_id = m.id
        order by e.kind, e.audience, e.id desc
      ) latest
      where latest.status <> 'sent'
    )
  );
$$;

create or replace function private.app_meeting_slot_free(
  slot_start timestamptz,
  slot_end timestamptz,
  except_id uuid
)
returns boolean
language sql
stable
set search_path = ''
as $$
  select not exists (
    select 1
    from public.app_meetings m
    cross join public.app_booking_settings s
    where m.status = 'booked'
      and (except_id is null or m.id <> except_id)
      and m.starts_at < slot_end + make_interval(mins => s.buffer_minutes)
      and m.ends_at + make_interval(mins => s.buffer_minutes) > slot_start
  );
$$;

revoke all on function private.app_meeting_json(public.app_meetings)
  from public, anon, authenticated;
revoke all on function private.app_meeting_slot_free(timestamptz, timestamptz, uuid)
  from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- The calendar
-- ---------------------------------------------------------------------------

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
        'startsAt', m.starts_at, 'endsAt', m.ends_at
      ) order by m.starts_at)
      from public.app_meetings m
      where m.status = 'booked'
        and m.ends_at > now() - interval '1 day'
        and (except_token is null or m.manage_token <> except_token)
    ), '[]'::jsonb)
  )
  from public.app_booking_settings s
  where s.id;
$$;

create or replace function public.app_booking_save_settings(payload jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.app_booking_settings
  set host_name = payload ->> 'hostName',
      host_title = payload ->> 'hostTitle',
      notify_emails = array(select jsonb_array_elements_text(payload -> 'notifyEmails')),
      meeting_title = payload ->> 'meetingTitle',
      meeting_url = nullif(payload ->> 'meetingUrl', ''),
      duration_minutes = (payload ->> 'durationMinutes')::integer,
      step_minutes = (payload ->> 'stepMinutes')::integer,
      buffer_minutes = (payload ->> 'bufferMinutes')::integer,
      timezone = payload ->> 'timezone',
      weekly_hours = payload -> 'weeklyHours',
      days_off = array(select jsonb_array_elements_text(payload -> 'daysOff')::date),
      min_notice_hours = (payload ->> 'minNoticeHours')::integer,
      max_days_ahead = (payload ->> 'maxDaysAhead')::integer,
      reminder_time = payload ->> 'reminderTime',
      is_accepting = (payload ->> 'isAccepting')::boolean,
      updated_at = now()
  where id;

  delete from public.app_booking_blocks where ends_at > now();
  insert into public.app_booking_blocks (starts_at, ends_at, label)
  select (b ->> 'startsAt')::timestamptz, (b ->> 'endsAt')::timestamptz, coalesce(b ->> 'label', '')
  from jsonb_array_elements(payload -> 'blocks') b
  where (b ->> 'endsAt')::timestamptz > now();
end;
$$;

create or replace function public.app_booking_save_questions(payload jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select count(*) from jsonb_array_elements(payload) q where q ->> 'core' in ('name', 'email')) <> 2 then
    raise exception 'The name and email questions cannot be removed.' using errcode = '22023';
  end if;

  delete from public.app_booking_questions
  where id not in (select (q ->> 'id')::uuid from jsonb_array_elements(payload) q);

  insert into public.app_booking_questions
    (id, position, kind, label, hint, placeholder, options, required, visible, core)
  select (q ->> 'id')::uuid, ord, q ->> 'kind', q ->> 'label',
    coalesce(q ->> 'hint', ''), coalesce(q ->> 'placeholder', ''),
    array(select jsonb_array_elements_text(q -> 'options')),
    (q ->> 'required')::boolean, (q ->> 'visible')::boolean, q ->> 'core'
  from jsonb_array_elements(payload) with ordinality as item(q, ord)
  on conflict (id) do update
  set position = excluded.position,
      kind = excluded.kind,
      label = excluded.label,
      hint = excluded.hint,
      placeholder = excluded.placeholder,
      options = excluded.options,
      required = excluded.required,
      visible = excluded.visible,
      core = excluded.core;
end;
$$;

-- ---------------------------------------------------------------------------
-- Meetings
-- ---------------------------------------------------------------------------

-- The lock makes bookings take turns, so two people can never get one slot.
create or replace function public.app_meeting_book(payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  slot_start timestamptz := (payload ->> 'startsAt')::timestamptz;
  slot_end timestamptz := (payload ->> 'endsAt')::timestamptz;
  guest_email text := lower(btrim(payload ->> 'email'));
  saved public.app_meetings;
begin
  perform pg_advisory_xact_lock(hashtext('app_meetings'));

  if not private.app_meeting_slot_free(slot_start, slot_end, null) then
    raise exception 'slot_taken' using errcode = 'P0001';
  end if;

  if (
    select count(*) from public.app_meetings m
    where m.email = guest_email and m.status = 'booked' and m.ends_at > now()
  ) >= 3 then
    raise exception 'too_many_meetings' using errcode = 'P0001';
  end if;

  insert into public.app_meetings
    (name, email, guest_timezone, starts_at, ends_at, answers, ip_hash)
  values (
    btrim(payload ->> 'name'), guest_email, payload ->> 'timezone',
    slot_start, slot_end, coalesce(payload -> 'answers', '[]'::jsonb),
    nullif(payload ->> 'ipHash', '')
  )
  returning * into saved;

  insert into public.app_meeting_events (meeting_id, kind, actor, to_starts_at)
  values (saved.id, 'booked', 'guest', saved.starts_at);

  return private.app_meeting_json(saved);
end;
$$;

create or replace function public.app_meeting_move(
  meeting_id uuid,
  slot_start timestamptz,
  slot_end timestamptz,
  actor text,
  reason text default null,
  guest_timezone text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  previous public.app_meetings;
  saved public.app_meetings;
begin
  perform pg_advisory_xact_lock(hashtext('app_meetings'));

  select * into previous from public.app_meetings m where m.id = app_meeting_move.meeting_id;
  if previous.id is null or previous.status <> 'booked' or previous.ends_at <= now() then
    raise exception 'not_open' using errcode = 'P0001';
  end if;
  if not private.app_meeting_slot_free(slot_start, slot_end, previous.id) then
    raise exception 'slot_taken' using errcode = 'P0001';
  end if;

  update public.app_meetings m
  set starts_at = slot_start,
      ends_at = slot_end,
      guest_timezone = coalesce(app_meeting_move.guest_timezone, m.guest_timezone),
      sequence = m.sequence + 1,
      scheduled_at = now(),
      reminded_at = null
  where m.id = previous.id
  returning * into saved;

  insert into public.app_meeting_events
    (meeting_id, kind, actor, from_starts_at, to_starts_at, reason)
  values (saved.id, 'moved', app_meeting_move.actor, previous.starts_at, saved.starts_at, nullif(app_meeting_move.reason, ''));

  return private.app_meeting_json(saved);
end;
$$;

create or replace function public.app_meeting_cancel(
  meeting_id uuid,
  actor text,
  reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  saved public.app_meetings;
begin
  update public.app_meetings m
  set status = 'cancelled',
      cancelled_at = now(),
      cancelled_by = app_meeting_cancel.actor,
      cancel_reason = nullif(app_meeting_cancel.reason, ''),
      sequence = m.sequence + 1
  where m.id = app_meeting_cancel.meeting_id
    and m.status = 'booked' and m.ends_at > now()
  returning * into saved;

  if saved.id is null then
    raise exception 'not_open' using errcode = 'P0001';
  end if;

  insert into public.app_meeting_events (meeting_id, kind, actor, from_starts_at, reason)
  values (saved.id, 'cancelled', app_meeting_cancel.actor, saved.starts_at, saved.cancel_reason);

  return private.app_meeting_json(saved);
end;
$$;

-- Only for a meeting that has already started: did the guest turn up or not.
create or replace function public.app_meeting_set_no_show(meeting_id uuid, no_show boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.app_meetings m
  set status = case when no_show then 'no_show' else 'booked' end
  where m.id = app_meeting_set_no_show.meeting_id
    and m.status = case when no_show then 'booked' else 'no_show' end
    and m.starts_at <= now();
  if not found then
    raise exception 'not_open' using errcode = 'P0001';
  end if;

  insert into public.app_meeting_events (meeting_id, kind, actor)
  values (app_meeting_set_no_show.meeting_id, case when no_show then 'no_show' else 'reopened' end, 'host');
end;
$$;

create or replace function public.app_meeting_set_note(meeting_id uuid, note text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.app_meetings m
  set host_note = nullif(btrim(note), '')
  where m.id = app_meeting_set_note.meeting_id;
$$;

create or replace function public.app_meeting_list()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(private.app_meeting_json(m) order by m.starts_at), '[]'::jsonb)
  from (
    select * from public.app_meetings order by starts_at desc limit 1000
  ) m;
$$;

create or replace function public.app_meeting_by_token(token uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select private.app_meeting_json(m)
  from public.app_meetings m
  where m.manage_token = token;
$$;

create or replace function public.app_meeting_detail(meeting_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select private.app_meeting_json(m) || jsonb_build_object(
    'events', coalesce((
      select jsonb_agg(jsonb_build_object(
        'kind', e.kind, 'actor', e.actor, 'fromStartsAt', e.from_starts_at,
        'toStartsAt', e.to_starts_at, 'reason', e.reason, 'createdAt', e.created_at
      ) order by e.id desc)
      from public.app_meeting_events e where e.meeting_id = m.id
    ), '[]'::jsonb),
    'emails', coalesce((
      select jsonb_agg(jsonb_build_object(
        'kind', e.kind, 'audience', e.audience, 'recipients', to_jsonb(e.recipients),
        'status', e.status, 'detail', e.detail, 'createdAt', e.created_at
      ) order by e.id desc)
      from public.app_meeting_emails e where e.meeting_id = m.id
    ), '[]'::jsonb)
  )
  from public.app_meetings m
  where m.id = app_meeting_detail.meeting_id;
$$;

-- ---------------------------------------------------------------------------
-- Emails and reminders
-- ---------------------------------------------------------------------------

create or replace function public.app_meeting_log_email(payload jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.app_meeting_emails (meeting_id, kind, audience, recipients, status, detail)
  values (
    (payload ->> 'meetingId')::uuid, payload ->> 'kind', payload ->> 'audience',
    array(select jsonb_array_elements_text(payload -> 'recipients')),
    payload ->> 'status', left(payload ->> 'detail', 500)
  );
$$;

create or replace function public.app_meeting_reminder_queue()
returns jsonb
language sql
security definer
set search_path = ''
as $$
  update public.app_booking_settings set reminders_ran_at = now() where id;

  select coalesce(jsonb_agg(private.app_meeting_json(m) order by m.starts_at), '[]'::jsonb)
  from public.app_meetings m
  where m.status = 'booked'
    and m.reminded_at is null
    and m.starts_at > now()
    and m.starts_at < now() + interval '26 hours'
    and (
      select count(*) from public.app_meeting_emails e
      where e.meeting_id = m.id and e.kind = 'reminder'
        and e.status = 'failed' and e.created_at > m.scheduled_at
    ) < 3;
$$;

-- True for one caller only, so two runs at once cannot both send.
create or replace function public.app_meeting_claim_reminder(meeting_id uuid, expected_sequence integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.app_meetings m
  set reminded_at = now()
  where m.id = app_meeting_claim_reminder.meeting_id
    and m.sequence = expected_sequence
    and m.status = 'booked'
    and m.reminded_at is null;
  return found;
end;
$$;

create or replace function public.app_meeting_release_reminder(meeting_id uuid, expected_sequence integer)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.app_meetings m
  set reminded_at = null
  where m.id = app_meeting_release_reminder.meeting_id
    and m.sequence = expected_sequence;
$$;

-- ---------------------------------------------------------------------------
-- Only the server may call these
-- ---------------------------------------------------------------------------

do $$
declare
  fn regprocedure;
begin
  for fn in
    select p.oid::regprocedure
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in (
        'app_booking_calendar', 'app_booking_save_settings', 'app_booking_save_questions',
        'app_meeting_book', 'app_meeting_move', 'app_meeting_cancel',
        'app_meeting_set_no_show', 'app_meeting_set_note', 'app_meeting_list',
        'app_meeting_by_token', 'app_meeting_detail', 'app_meeting_log_email',
        'app_meeting_reminder_queue', 'app_meeting_claim_reminder',
        'app_meeting_release_reminder'
      )
  loop
    execute format('revoke all on function %s from public, anon, authenticated', fn);
    execute format('grant execute on function %s to service_role', fn);
  end loop;
end $$;
