-- Interview hours and the invite email (Ghulam, 2 Jan 2027).
-- Each interviewer sets, per campaign, the weekly hours candidates may book
-- and how long one interview is. Hours of two open campaigns never overlap
-- for the same person. The invite email is a template on the campaign, sent
-- in the name of whoever made the campaign unless another name is set.

create table public.app_hiring_hours (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.app_hiring_campaigns (id) on delete cascade,
  person_id uuid not null references auth.users (id) on delete cascade,
  minutes smallint not null check (minutes in (15, 20, 30, 45, 60, 90)),
  -- {"1": [["14:00", "18:00"]]}: the day of the week (0 is Sunday) and its times.
  hours jsonb not null check (
    jsonb_typeof(hours) = 'object' and pg_column_size(hours) <= 4000
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint app_hiring_hours_once unique (campaign_id, person_id)
);
create index app_hiring_hours_person_idx on public.app_hiring_hours (person_id);

alter table public.app_hiring_hours enable row level security;
create policy "Hiring reads hours" on public.app_hiring_hours
  for select to authenticated
  using (
    (select private.can_see('hiring'))
    or private.hiring_access_level(campaign_id) is not null
  );
revoke all on public.app_hiring_hours from public, anon, authenticated;
grant select on public.app_hiring_hours to authenticated;

create trigger log_added after insert on public.app_hiring_hours
  referencing new table as new_rows
  for each statement execute function private.log_rows();
create trigger log_changed after update on public.app_hiring_hours
  referencing old table as old_rows new table as new_rows
  for each statement execute function private.log_rows();
create trigger log_removed after delete on public.app_hiring_hours
  referencing old table as old_rows
  for each statement execute function private.log_rows();

-- One row per window: the day, from and to.
create function private.hiring_windows(hours jsonb)
returns table (day text, from_at text, to_at text)
language sql
immutable
set search_path = ''
as $$
  select d.key, w.value ->> 0, w.value ->> 1
  from jsonb_each(hours) d
  cross join lateral jsonb_array_elements(d.value) w;
$$;
revoke all on function private.hiring_windows(jsonb) from public, anon, authenticated;

-- The signed-in interviewer's own hours on a campaign. Empty hours take them
-- away. Says which campaign is in the way when they overlap.
create function public.app_hiring_hours_save(
  campaign uuid,
  slot_minutes integer,
  week jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  clash record;
begin
  if me is null or not coalesce(public.app_hiring_may_invite(campaign), false) then
    raise exception 'hiring_denied' using errcode = '42501';
  end if;
  if week is null or jsonb_typeof(week) <> 'object' or exists (
    select 1 from jsonb_each(week) d
    where d.key !~ '^[0-6]$' or jsonb_typeof(d.value) <> 'array'
  ) then
    raise exception 'hiring_hours' using errcode = '22023';
  end if;
  if exists (
    select 1 from private.hiring_windows(week) w
    where coalesce(w.from_at, '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
      or coalesce(w.to_at, '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$|^24:00$'
      or w.to_at <= w.from_at
  ) then
    raise exception 'hiring_hours' using errcode = '22023';
  end if;

  -- One change at a time per person, the same lock a booking takes.
  perform pg_advisory_xact_lock(hashtext('interviewer:' || me));

  if not exists (select 1 from private.hiring_windows(week)) then
    delete from public.app_hiring_hours
    where campaign_id = campaign and person_id = me;
    return jsonb_build_object('ok', true);
  end if;

  select c.title, mine.day, mine.from_at, mine.to_at into clash
  from public.app_hiring_hours h
  join public.app_hiring_campaigns c on c.id = h.campaign_id and c.is_open
  cross join lateral private.hiring_windows(h.hours) mine
  join private.hiring_windows(week) wanted
    on wanted.day = mine.day
    and wanted.from_at < mine.to_at and wanted.to_at > mine.from_at
  where h.person_id = me and h.campaign_id <> campaign
  order by mine.day, mine.from_at
  limit 1;
  if found then
    return jsonb_build_object(
      'ok', false, 'title', clash.title, 'day', clash.day,
      'from', clash.from_at, 'to', clash.to_at
    );
  end if;

  insert into public.app_hiring_hours (campaign_id, person_id, minutes, hours)
  values (campaign, me, slot_minutes, week)
  on conflict (campaign_id, person_id) do update set
    minutes = excluded.minutes, hours = excluded.hours, updated_at = now();
  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.app_hiring_hours_save(uuid, integer, jsonb) from public, anon;
grant execute on function public.app_hiring_hours_save(uuid, integer, jsonb) to authenticated;

-- Someone who stops being an interviewer on a campaign gives those hours back.
create function private.hiring_hours_drop()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  person uuid := coalesce(old.profile_id, old.client_user_id);
begin
  if tg_op = 'UPDATE' and new.can_change then
    return null;
  end if;
  if old.profile_id is not null and private.has_tab(person, 'hiring', 'write') then
    return null;
  end if;
  delete from public.app_hiring_hours
  where campaign_id = old.campaign_id and person_id = person;
  return null;
end;
$$;
revoke all on function private.hiring_hours_drop() from public, anon, authenticated;
create trigger app_hiring_hours_drop
  after delete or update of can_change on public.app_hiring_access
  for each row execute function private.hiring_hours_drop();

-- The same as before, and everyone with interview hours here too.
create or replace function public.app_hiring_interviewers(campaign uuid)
returns table (
  person_id uuid,
  kind text,
  full_name text,
  email text,
  calendar_email text,
  calendar_source text,
  is_me boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  with people as (
    select p.id, 'team'::text as kind, p.full_name, u.email::text as email
    from private.hiring_watchers w
    join public.app_profiles p on p.id = w.profile_id
    join auth.users u on u.id = p.id
    where p.is_active and p.archived_at is null
    union
    select p.id, 'team', p.full_name, u.email::text
    from public.app_hiring_access a
    join public.app_profiles p on p.id = a.profile_id
    join auth.users u on u.id = p.id
    where a.campaign_id = campaign and a.can_change
      and p.is_active and p.archived_at is null
    union
    select c.id, 'outside', c.full_name, c.email
    from public.app_hiring_access a
    join public.app_client_users c on c.id = a.client_user_id
    where a.campaign_id = campaign and a.can_change and c.archived_at is null
    union
    select p.id, 'team', p.full_name, u.email::text
    from public.app_hiring_hours h
    join public.app_profiles p on p.id = h.person_id
    join auth.users u on u.id = p.id
    where h.campaign_id = campaign
      and p.is_active and p.archived_at is null
    union
    select p.id, 'team', p.full_name, u.email::text
    from public.app_profiles p
    join auth.users u on u.id = p.id
    where p.id = auth.uid()
    union
    select c.id, 'outside', c.full_name, c.email
    from public.app_client_users c
    where c.id = auth.uid() and c.archived_at is null
  )
  select x.id, x.kind, coalesce(nullif(x.full_name, ''), x.email), x.email,
    c ->> 'email', c ->> 'source', x.id = auth.uid()
  from people x
  cross join lateral (select private.calendar_of(x.id) as c) cal
  where public.app_hiring_may_invite(campaign)
  order by x.id = auth.uid() desc, 3;
$$;

-- The invite email. Empty means the words the app starts with.
alter table public.app_hiring_campaigns
  add column invite_from text not null default ''
    check (length(invite_from) <= 80),
  add column invite_subject text not null default ''
    check (length(invite_subject) <= 200),
  add column invite_body text not null default ''
    check (length(invite_body) <= 5000);
grant update (invite_from, invite_subject, invite_body)
  on public.app_hiring_campaigns to authenticated;

create function private.hiring_sender(campaign uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(nullif(btrim(c.invite_from), ''), nullif(btrim(p.full_name), ''), '')
  from public.app_hiring_campaigns c
  left join public.app_profiles p on p.id = c.created_by
  where c.id = campaign;
$$;
revoke all on function private.hiring_sender(uuid) from public, anon, authenticated;

create function public.app_hiring_sender(campaign uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select private.hiring_sender(campaign)
  where public.app_hiring_may_invite(campaign);
$$;
revoke all on function public.app_hiring_sender(uuid) from public, anon;
grant execute on function public.app_hiring_sender(uuid) to authenticated;

-- New invites read the interviewer's hours as they are now. The ones already
-- sent keep the days and hours they were sent with.
alter table public.app_hiring_bookings
  add column uses_hours boolean not null default false;
grant select (uses_hours) on public.app_hiring_bookings to authenticated;

create or replace function public.app_hiring_booking_create(payload jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  made uuid;
begin
  insert into public.app_hiring_bookings (
    application_id, campaign_id, interviewer_id, interviewer_kind,
    interviewer_name, token, duration_minutes, timezone, from_date, to_date,
    weekdays, day_from, day_to, message, created_by, uses_hours
  )
  select a.id, a.campaign_id,
    (payload ->> 'interviewer_id')::uuid,
    payload ->> 'interviewer_kind',
    left(payload ->> 'interviewer_name', 200),
    payload ->> 'token',
    (payload ->> 'duration_minutes')::smallint,
    payload ->> 'timezone',
    (payload ->> 'from_date')::date,
    (payload ->> 'to_date')::date,
    array(select jsonb_array_elements_text(payload -> 'weekdays')::smallint),
    payload ->> 'day_from',
    payload ->> 'day_to',
    coalesce(payload ->> 'message', ''),
    (payload ->> 'created_by')::uuid,
    coalesce((payload ->> 'uses_hours')::boolean, false)
  from public.app_hiring_applications a
  where a.id = (payload ->> 'application_id')::uuid
    and a.campaign_id = (payload ->> 'campaign_id')::uuid
  returning id into made;
  return made;
end;
$$;

create or replace function public.app_hiring_booking_get(
  wanted text,
  by_id boolean default false
)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', b.id, 'token', b.token, 'status', b.status,
    'applicationId', b.application_id, 'campaignId', b.campaign_id,
    'interviewerId', b.interviewer_id, 'interviewerKind', b.interviewer_kind,
    'interviewerName', b.interviewer_name,
    'interviewerEmail', coalesce(
      (select u.email::text from auth.users u where u.id = b.interviewer_id), ''),
    'durationMinutes', b.duration_minutes, 'timezone', b.timezone,
    'fromDate', b.from_date, 'toDate', b.to_date, 'weekdays', to_jsonb(b.weekdays),
    'dayFrom', b.day_from, 'dayTo', b.day_to, 'message', b.message,
    'startsAt', b.starts_at, 'endsAt', b.ends_at,
    'googleEventId', b.google_event_id, 'meetUrl', b.meet_url,
    'createdBy', b.created_by,
    'candidateName', a.full_name, 'candidateEmail', a.email,
    'role', c.title, 'roleOpen', c.is_open,
    'usesHours', b.uses_hours,
    'hours', (select h.hours from public.app_hiring_hours h
      where h.campaign_id = b.campaign_id and h.person_id = b.interviewer_id),
    'senderName', private.hiring_sender(b.campaign_id)
  )
  from public.app_hiring_bookings b
  join public.app_hiring_applications a on a.id = b.application_id
  join public.app_hiring_campaigns c on c.id = b.campaign_id
  where case when by_id then b.id::text = wanted else b.token = wanted end
  limit 1;
$$;

-- A booking alert opens the applicant, not only the campaign.
create or replace function public.app_hiring_booking_alert(
  booking uuid,
  heading text,
  detail text
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.app_notifications (profile_id, kind, title, body, href)
  select distinct p.id, 'hiring_booking', left(heading, 200), left(detail, 500),
    '/hiring/' || b.campaign_id || '?applicant=' || b.application_id
  from public.app_hiring_bookings b
  join public.app_profiles p on p.id in (b.interviewer_id, b.created_by)
  where b.id = booking and p.is_active and p.archived_at is null;
$$;

-- The same as before. Only the alert of a new reply opens the applicant now.
create or replace function public.app_hiring_mail_store(rows jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  added integer;
begin
  with incoming as (
    select * from jsonb_to_recordset(rows) as r(
      gmail_id text, thread_id text, candidate_email text, direction text,
      from_name text, from_email text, to_emails text[], cc_emails text[],
      subject text, body text, snippet text, message_id text, refs text,
      attachments jsonb, sent_at timestamptz, sent_by uuid, sent_by_name text,
      alert boolean
    )
  ),
  kept as (
    insert into public.app_hiring_mail (
      gmail_id, thread_id, candidate_email, direction, from_name, from_email,
      to_emails, cc_emails, subject, body, snippet, message_id, refs,
      attachments, sent_at, sent_by, sent_by_name
    )
    select gmail_id, thread_id, lower(candidate_email), direction,
      left(coalesce(from_name, ''), 200), left(coalesce(from_email, ''), 254),
      coalesce(to_emails, '{}'), coalesce(cc_emails, '{}'),
      left(coalesce(subject, ''), 500), left(coalesce(body, ''), 50000),
      left(coalesce(snippet, ''), 300), left(coalesce(message_id, ''), 500),
      left(coalesce(refs, ''), 2000), coalesce(attachments, '[]'::jsonb),
      sent_at, sent_by, coalesce(sent_by_name, '')
    from incoming
    on conflict (gmail_id) do update set
      sent_by = coalesce(public.app_hiring_mail.sent_by, excluded.sent_by),
      sent_by_name = case when public.app_hiring_mail.sent_by_name = ''
        then excluded.sent_by_name else public.app_hiring_mail.sent_by_name end
    returning gmail_id, (xmax = 0) as fresh
  ),
  alerts as (
    insert into public.app_notifications (profile_id, kind, title, body, href)
    select w.profile_id, 'hiring_mail',
      'Email from ' || coalesce(nullif(i.from_name, ''), i.from_email),
      left(coalesce(nullif(i.subject, ''), i.snippet), 200),
      coalesce(
        (select '/hiring/' || a.campaign_id || '?applicant=' || a.id from public.app_hiring_applications a
         where lower(a.email) = lower(i.candidate_email)
         order by a.created_at desc limit 1),
        '/hiring')
    from incoming i
    join kept k on k.gmail_id = i.gmail_id and k.fresh
    cross join private.hiring_watchers w
    join public.app_profiles p on p.id = w.profile_id
    where i.direction = 'in' and coalesce(i.alert, false)
      and p.is_active and p.archived_at is null
    returning 1
  )
  select count(*) filter (where fresh) into added from kept;
  return added;
end;
$$;
