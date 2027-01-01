-- Interview scheduling (Ghulam, 1 Jan 2027). Every interviewer connects
-- their own Google Calendar; a candidate gets a private link and picks a time
-- that is free on that calendar and not taken by another interview. The
-- event is made on the interviewer's calendar with a Google Meet link.

-- One Google Calendar login per person: a team member (profile) or someone
-- outside the team (client portal account). The token is sealed by the app;
-- only the server (service role) ever reads it.
create table if not exists private.calendar_logins (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid unique references public.app_profiles (id) on delete cascade,
  client_user_id uuid unique references public.app_client_users (id) on delete cascade,
  account_email text not null check (length(account_email) <= 254),
  calendar_id text not null default 'primary',
  ciphertext text not null,
  nonce text not null,
  auth_tag text not null,
  key_version integer not null,
  connected_at timestamptz not null default now(),
  last_ok_at timestamptz,
  last_error text,
  check (num_nonnulls(profile_id, client_user_id) = 1)
);
revoke all on private.calendar_logins from public, anon, authenticated;

-- Whose calendar a person books on: their own login, or the Sales calendar
-- when it is their own Google account (or they connected it) (Ghulam: "For me, it is going to be
-- my personal, which we are using for sales").
create or replace function private.calendar_of(person uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select jsonb_build_object(
        'source', 'own', 'email', l.account_email, 'calendarId', l.calendar_id,
        'ciphertext', l.ciphertext, 'nonce', l.nonce, 'authTag', l.auth_tag,
        'keyVersion', l.key_version)
     from private.calendar_logins l
     where l.profile_id = person or l.client_user_id = person
     limit 1),
    (select jsonb_build_object(
        'source', 'sales', 'email', g.account_email, 'calendarId', g.calendar_id,
        'ciphertext', g.ciphertext, 'nonce', g.nonce, 'authTag', g.auth_tag,
        'keyVersion', g.key_version)
     from public.app_sales_google g
     where g.id and (
       g.connected_by = person
       or lower(g.account_email) = (
         select lower(u.email::text) from auth.users u where u.id = person)
     )
     limit 1)
  );
$$;
revoke all on function private.calendar_of(uuid) from public, anon, authenticated;

-- The server reads and saves logins.
create or replace function public.app_calendar_secret(person uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$ select private.calendar_of(person); $$;

create or replace function public.app_calendar_save(payload jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  person uuid := (payload ->> 'person')::uuid;
  outside boolean := coalesce((payload ->> 'outside')::boolean, false);
begin
  delete from private.calendar_logins
  where profile_id = person or client_user_id = person;
  insert into private.calendar_logins (
    profile_id, client_user_id, account_email, calendar_id,
    ciphertext, nonce, auth_tag, key_version, last_ok_at
  ) values (
    case when outside then null else person end,
    case when outside then person else null end,
    left(payload ->> 'email', 254),
    coalesce(payload ->> 'calendarId', 'primary'),
    payload ->> 'ciphertext',
    payload ->> 'nonce',
    payload ->> 'authTag',
    (payload ->> 'keyVersion')::integer,
    now()
  );
end;
$$;

create or replace function public.app_calendar_clear(person uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from private.calendar_logins
  where profile_id = person or client_user_id = person;
$$;

create or replace function public.app_calendar_health(person uuid, problem text)
returns void
language sql
security definer
set search_path = ''
as $$
  update private.calendar_logins set
    last_ok_at = case when problem is null then now() else last_ok_at end,
    last_error = left(problem, 300)
  where profile_id = person or client_user_id = person;
$$;

-- The signed-in person's own calendar, for the "Your calendar" line.
create or replace function public.app_my_calendar()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case when c is null then null else jsonb_build_object(
    'source', c ->> 'source', 'email', c ->> 'email',
    'problem', (select l.last_error from private.calendar_logins l
                where l.profile_id = auth.uid() or l.client_user_id = auth.uid()
                limit 1)
  ) end
  from (select private.calendar_of(auth.uid()) as c) x;
$$;

-- Interview invites and bookings. Reading follows the campaign; every change
-- goes through the server, which checks who may invite and talks to Google.
create table if not exists public.app_hiring_bookings (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.app_hiring_applications (id) on delete cascade,
  campaign_id uuid not null references public.app_hiring_campaigns (id) on delete cascade,
  interviewer_id uuid not null,
  interviewer_kind text not null check (interviewer_kind in ('team', 'outside')),
  interviewer_name text not null check (length(interviewer_name) <= 200),
  token text not null unique check (length(token) between 20 and 80),
  duration_minutes smallint not null check (duration_minutes between 10 and 180),
  timezone text not null check (length(timezone) <= 60),
  from_date date not null,
  to_date date not null,
  weekdays smallint[] not null,
  day_from text not null check (day_from ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  day_to text not null check (day_to ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$|^24:00$'),
  message text not null default '' check (length(message) <= 2000),
  status text not null default 'invited' check (status in ('invited', 'booked', 'cancelled')),
  starts_at timestamptz,
  ends_at timestamptz,
  google_event_id text,
  meet_url text,
  booked_at timestamptz,
  cancelled_at timestamptz,
  cancelled_by text check (cancelled_by in ('candidate', 'team')),
  reminded_at timestamptz,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (to_date >= from_date and to_date - from_date <= 62),
  check (day_to > day_from),
  check (status <> 'booked' or (starts_at is not null and ends_at > starts_at))
);
create index if not exists app_hiring_bookings_application_idx
  on public.app_hiring_bookings (application_id, created_at desc);
create index if not exists app_hiring_bookings_campaign_idx
  on public.app_hiring_bookings (campaign_id);
create index if not exists app_hiring_bookings_busy_idx
  on public.app_hiring_bookings (interviewer_id, starts_at)
  where status = 'booked';

alter table public.app_hiring_bookings enable row level security;
drop policy if exists "Hiring reads bookings" on public.app_hiring_bookings;
create policy "Hiring reads bookings" on public.app_hiring_bookings
  for select to authenticated
  using (
    private.can_see('hiring')
    or private.hiring_access_level(campaign_id) is not null
  );
revoke all on public.app_hiring_bookings from public, anon, authenticated;
-- Everything but the candidate's private link.
grant select (
  id, application_id, campaign_id, interviewer_id, interviewer_kind,
  interviewer_name, duration_minutes, timezone, from_date, to_date, weekdays,
  day_from, day_to, message, status, starts_at, ends_at, meet_url, booked_at,
  cancelled_at, cancelled_by, created_by, created_at, updated_at
) on public.app_hiring_bookings to authenticated;

-- May the signed-in person send interview invites on this campaign?
create or replace function public.app_hiring_may_invite(campaign uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.can_change('hiring')
    or coalesce(private.hiring_access_level(campaign) = 'write', false);
$$;

-- Who can take an interview on this campaign, with their calendar: the
-- people who get new-CV alerts (Ghulam), everyone given the campaign as an
-- Interviewer, and the person asking.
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

-- The server's side of bookings.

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
    weekdays, day_from, day_to, message, created_by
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
    (payload ->> 'created_by')::uuid
  from public.app_hiring_applications a
  where a.id = (payload ->> 'application_id')::uuid
    and a.campaign_id = (payload ->> 'campaign_id')::uuid
  returning id into made;
  return made;
end;
$$;

create or replace function public.app_hiring_booking_token(booking uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$ select token from public.app_hiring_bookings where id = booking; $$;

-- Everything the candidate's page and the server need, by the private link
-- or by id.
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
    'role', c.title, 'roleOpen', c.is_open
  )
  from public.app_hiring_bookings b
  join public.app_hiring_applications a on a.id = b.application_id
  join public.app_hiring_campaigns c on c.id = b.campaign_id
  where case when by_id then b.id::text = wanted else b.token = wanted end
  limit 1;
$$;

-- Other interviews already booked with this interviewer, so none overlap.
create or replace function public.app_hiring_booking_busy(
  interviewer uuid,
  from_at timestamptz,
  to_at timestamptz,
  except_booking uuid
)
returns table (starts_at timestamptz, ends_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select b.starts_at, b.ends_at from public.app_hiring_bookings b
  where b.interviewer_id = interviewer and b.status = 'booked'
    and b.id <> coalesce(except_booking, '00000000-0000-0000-0000-000000000000')
    and b.starts_at < to_at and b.ends_at > from_at;
$$;

-- Takes a time: one at a time per interviewer, and never over another
-- booked interview. Returns the times it had before, so a failed Google
-- call can put them back.
create or replace function public.app_hiring_booking_claim(
  booking uuid,
  starts timestamptz,
  ends timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  found public.app_hiring_bookings%rowtype;
begin
  select * into found from public.app_hiring_bookings where id = booking;
  if found.id is null or found.status = 'cancelled' then
    return jsonb_build_object('ok', false, 'reason', 'gone');
  end if;
  perform pg_advisory_xact_lock(hashtext('interviewer:' || found.interviewer_id));
  if exists (
    select 1 from public.app_hiring_bookings b
    where b.interviewer_id = found.interviewer_id and b.status = 'booked'
      and b.id <> booking and b.starts_at < ends and b.ends_at > starts
  ) then
    return jsonb_build_object('ok', false, 'reason', 'taken');
  end if;
  update public.app_hiring_bookings set
    status = 'booked', starts_at = starts, ends_at = ends,
    booked_at = now(), reminded_at = null, updated_at = now()
  where id = booking;
  return jsonb_build_object(
    'ok', true, 'wasStatus', found.status,
    'wasStartsAt', found.starts_at, 'wasEndsAt', found.ends_at
  );
end;
$$;

create or replace function public.app_hiring_booking_restore(
  booking uuid,
  was_status text,
  was_starts timestamptz,
  was_ends timestamptz
)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.app_hiring_bookings set
    status = was_status, starts_at = was_starts, ends_at = was_ends,
    updated_at = now()
  where id = booking;
$$;

create or replace function public.app_hiring_booking_event(
  booking uuid,
  event_id text,
  meet text
)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.app_hiring_bookings set
    google_event_id = coalesce(event_id, google_event_id),
    meet_url = coalesce(meet, meet_url),
    updated_at = now()
  where id = booking;
$$;

create or replace function public.app_hiring_booking_cancel(booking uuid, by_whom text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.app_hiring_bookings set
    status = 'cancelled', cancelled_at = now(), cancelled_by = by_whom,
    updated_at = now()
  where id = booking and status <> 'cancelled';
$$;

-- A bell alert for the team members an interview concerns.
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
    '/hiring/' || b.campaign_id
  from public.app_hiring_bookings b
  join public.app_profiles p on p.id in (b.interviewer_id, b.created_by)
  where b.id = booking and p.is_active and p.archived_at is null;
$$;

-- Reminders: booked interviews starting within three hours, not yet reminded.
create or replace function public.app_hiring_booking_due()
returns setof text
language sql
stable
security definer
set search_path = ''
as $$
  select b.token from public.app_hiring_bookings b
  where b.status = 'booked' and b.reminded_at is null
    and b.starts_at > now() and b.starts_at <= now() + interval '3 hours'
    and b.booked_at <= now() - interval '30 minutes';
$$;

create or replace function public.app_hiring_booking_reminded(booking uuid)
returns boolean
language sql
security definer
set search_path = ''
as $$
  update public.app_hiring_bookings set reminded_at = now()
  where id = booking and reminded_at is null
  returning true;
$$;

revoke all on function
  public.app_calendar_secret(uuid),
  public.app_calendar_save(jsonb),
  public.app_calendar_clear(uuid),
  public.app_calendar_health(uuid, text),
  public.app_hiring_booking_create(jsonb),
  public.app_hiring_booking_token(uuid),
  public.app_hiring_booking_get(text, boolean),
  public.app_hiring_booking_busy(uuid, timestamptz, timestamptz, uuid),
  public.app_hiring_booking_claim(uuid, timestamptz, timestamptz),
  public.app_hiring_booking_restore(uuid, text, timestamptz, timestamptz),
  public.app_hiring_booking_event(uuid, text, text),
  public.app_hiring_booking_cancel(uuid, text),
  public.app_hiring_booking_alert(uuid, text, text),
  public.app_hiring_booking_due(),
  public.app_hiring_booking_reminded(uuid)
from public, anon, authenticated;
grant execute on function
  public.app_calendar_secret(uuid),
  public.app_calendar_save(jsonb),
  public.app_calendar_clear(uuid),
  public.app_calendar_health(uuid, text),
  public.app_hiring_booking_create(jsonb),
  public.app_hiring_booking_token(uuid),
  public.app_hiring_booking_get(text, boolean),
  public.app_hiring_booking_busy(uuid, timestamptz, timestamptz, uuid),
  public.app_hiring_booking_claim(uuid, timestamptz, timestamptz),
  public.app_hiring_booking_restore(uuid, text, timestamptz, timestamptz),
  public.app_hiring_booking_event(uuid, text, text),
  public.app_hiring_booking_cancel(uuid, text),
  public.app_hiring_booking_alert(uuid, text, text),
  public.app_hiring_booking_due(),
  public.app_hiring_booking_reminded(uuid)
to service_role;

revoke all on function
  public.app_my_calendar(),
  public.app_hiring_may_invite(uuid),
  public.app_hiring_interviewers(uuid)
from public, anon;
grant execute on function
  public.app_my_calendar(),
  public.app_hiring_may_invite(uuid),
  public.app_hiring_interviewers(uuid)
to authenticated;

-- The bell kind for bookings.
alter table public.app_notifications drop constraint app_notifications_kind_known;
alter table public.app_notifications add constraint app_notifications_kind_known
  check (kind in (
    'env_access', 'project_member', 'project_lead', 'week_planned',
    'task_assigned', 'session_revoked', 'sales_meeting', 'sales_meeting_soon',
    'sales_notes_due', 'sales_step', 'sales_follow_up', 'task_chat',
    'task_people', 'team_chat', 'channel_chat', 'channel_people',
    'announcement', 'contract', 'client_meeting', 'client_file',
    'client_payment', 'performance', 'hiring_application', 'hiring_booking'
  ));

-- Reminder emails every five minutes, through the same address and secret
-- as the booking reminders.
select cron.unschedule('hiring-reminders')
where exists (select 1 from cron.job where jobname = 'hiring-reminders');
select cron.schedule('hiring-reminders', '*/5 * * * *', $cron$
  select net.http_post(
    url := (
      select replace(decrypted_secret, '/api/booking/reminders', '/api/hiring/reminders')
      from vault.decrypted_secrets where name = 'booking_reminder_url'
    ),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-notification-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'booking_reminder_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
$cron$);
