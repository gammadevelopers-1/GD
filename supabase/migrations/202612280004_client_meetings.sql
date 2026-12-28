-- Meetings with a client, booked from the project page (28 Dec 2026).

create table public.app_client_meetings (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.app_work_projects (id) on delete cascade,
  title text not null default '' check (length(title) <= 160),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  host_id uuid references public.app_profiles (id) on delete set null,
  host_name text not null,
  link text not null default '' check (length(link) <= 1000 and (link = '' or link ~* '^https://')),
  note text not null default '' check (length(note) <= 2000),
  status text not null default 'booked' check (status in ('booked', 'cancelled')),
  google_event_id text,
  booked_by uuid references public.app_profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  -- When this time was picked. A reminder that was already due by then is not sent.
  timed_at timestamptz not null default now(),
  check (ends_at > starts_at and ends_at <= starts_at + interval '1 day')
);
create index app_client_meetings_project_idx on public.app_client_meetings (project_id, starts_at);
create index app_client_meetings_next_idx on public.app_client_meetings (starts_at) where status = 'booked';

-- One row per reminder that went out. A new time is a new row.
create table public.app_client_meeting_reminders (
  meeting_id uuid not null references public.app_client_meetings (id) on delete cascade,
  client_id uuid not null references public.app_client_users (id) on delete cascade,
  kind text not null check (kind in ('day', 'morning')),
  starts_at timestamptz not null,
  sent_at timestamptz not null default now(),
  primary key (meeting_id, client_id, kind, starts_at)
);
create index app_client_meeting_reminders_client_idx on public.app_client_meeting_reminders (client_id);

alter table public.app_client_meetings enable row level security;
alter table public.app_client_meeting_reminders enable row level security;
revoke all on public.app_client_meetings, public.app_client_meeting_reminders
  from public, anon, authenticated;

create function private.client_zone(client uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select nullif(u.timezone, '') from public.app_client_users u where u.id = client),
    'Asia/Karachi'
  )
$$;

create function private.meeting_when(at timestamptz, zone text)
returns text
language sql
stable
set search_path = ''
as $$
  select to_char(at at time zone zone, 'FMDay FMDD FMMonth, FMHH12:MI AM')
$$;

create function private.tell_client_meeting(meeting uuid, headline text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.app_client_meetings;
  client uuid;
begin
  select * into m from public.app_client_meetings x where x.id = meeting;
  foreach client in array private.project_clients(m.project_id) loop
    perform private.tell_clients(
      array[client], 'client_meeting', format(headline, m.host_name),
      private.meeting_when(m.starts_at, private.client_zone(client)),
      private.client_page(m.project_id)
    );
  end loop;
  if m.host_id is not null then
    perform private.deliver_notification(
      array[m.host_id], 'client_meeting',
      (select left(p.name, 100) || ': client meeting' from public.app_work_projects p where p.id = m.project_id),
      case when m.status = 'cancelled' then 'Cancelled, ' else '' end
        || private.meeting_when(m.starts_at, 'Asia/Karachi'),
      '/tasks/projects/' || m.project_id
    );
  end if;
end;
$$;

create function public.app_client_meeting_save(target uuid, payload jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  old public.app_client_meetings;
  home uuid := (payload ->> 'project')::uuid;
  host uuid := (payload ->> 'host')::uuid;
  from_time timestamptz := (payload ->> 'startsAt')::timestamptz;
  to_time timestamptz := (payload ->> 'endsAt')::timestamptz;
  who text;
  saved uuid := target;
begin
  if target is not null then
    select * into old from public.app_client_meetings m
    where m.id = target and m.status = 'booked' for update;
    if not found then
      raise exception 'That meeting was not found.' using errcode = 'P0001';
    end if;
    home := old.project_id;
  end if;
  if not coalesce(private.runs_project(home), false) then
    raise exception 'Only the project''s manager can set up a meeting.' using errcode = '42501';
  end if;
  if cardinality(private.project_clients(home)) = 0 then
    raise exception 'Invite the client to the project first.' using errcode = 'P0001';
  end if;
  if from_time is null or to_time is null or to_time <= from_time then
    raise exception 'Pick a start and an end.' using errcode = 'P0001';
  end if;
  if from_time < now() and from_time is distinct from old.starts_at then
    raise exception 'That time has passed.' using errcode = 'P0001';
  end if;
  select coalesce(nullif(btrim(a.display_name), ''), a.full_name) into who
  from public.app_profiles a where a.id = host and a.is_active and a.archived_at is null;
  if who is null then
    raise exception 'Pick who the meeting is with.' using errcode = 'P0001';
  end if;

  if target is null then
    insert into public.app_client_meetings
      (project_id, title, starts_at, ends_at, host_id, host_name, link, note, booked_by)
    values (
      home, btrim(coalesce(payload ->> 'title', '')), from_time, to_time, host, who,
      btrim(coalesce(payload ->> 'link', '')), btrim(coalesce(payload ->> 'note', '')), auth.uid()
    )
    returning id into saved;
    perform private.tell_client_meeting(saved, 'Meeting with %s');
  else
    update public.app_client_meetings m
    set title = btrim(coalesce(payload ->> 'title', '')),
        starts_at = from_time, ends_at = to_time, host_id = host, host_name = who,
        link = btrim(coalesce(payload ->> 'link', '')),
        note = btrim(coalesce(payload ->> 'note', '')),
        timed_at = case when m.starts_at = from_time then m.timed_at else now() end
    where m.id = target;
    if old.starts_at <> from_time then
      perform private.tell_client_meeting(saved, 'Your meeting with %s has a new time');
    end if;
  end if;
  return saved;
end;
$$;

create function public.app_client_meeting_cancel(target uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  home uuid;
begin
  select m.project_id into home from public.app_client_meetings m
  where m.id = target and m.status = 'booked' for update;
  if home is null then
    raise exception 'That meeting was not found.' using errcode = 'P0001';
  end if;
  if not coalesce(private.runs_project(home), false) then
    raise exception 'Only the project''s manager can cancel a meeting.' using errcode = '42501';
  end if;
  update public.app_client_meetings m set status = 'cancelled' where m.id = target;
  perform private.tell_client_meeting(target, 'Your meeting with %s is cancelled');
end;
$$;

-- What Google Calendar gave the meeting.
create function public.app_client_meeting_synced(target uuid, event_id text, meet_url text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.app_client_meetings m
  set google_event_id = event_id,
      link = case when m.link = '' then coalesce(meet_url, '') else m.link end
  where m.id = target
$$;

create function private.client_meeting_json(m public.app_client_meetings)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', m.id, 'project', m.project_id, 'project_name', p.name, 'title', m.title,
    'starts_at', m.starts_at, 'ends_at', m.ends_at, 'host', m.host_id, 'host_name', m.host_name,
    'link', m.link, 'note', m.note, 'status', m.status, 'google_event_id', m.google_event_id
  )
  from public.app_work_projects p where p.id = m.project_id
$$;

-- Booked and not over yet. For the team: the ones they host or whose project they run.
create function public.app_client_meetings_next(home uuid default null, until timestamptz default null)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(private.client_meeting_json(m) order by m.starts_at), '[]'::jsonb)
  from public.app_client_meetings m
  where m.status = 'booked' and m.ends_at > now()
    and (home is null or m.project_id = home)
    and (until is null or m.starts_at < until)
    and (
      private.is_work_client(m.project_id)
      or (
        (select private.current_app_role()) is not null
        and (m.host_id = (select auth.uid()) or private.runs_project(m.project_id))
      )
    )
$$;

-- What the project page needs: does this person run it, and who the clients are.
create function public.app_project_side(home uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'runs', coalesce(private.runs_project(p.id), false),
    'clients', coalesce((
      select jsonb_agg(jsonb_build_object(
        'name', coalesce(nullif(btrim(u.full_name), ''), u.email), 'timezone', nullif(u.timezone, '')
      ) order by u.full_name)
      from public.app_client_users u where u.id = any (private.project_clients(p.id))
    ), '[]'::jsonb)
  )
  from public.app_work_projects p
  where p.id = home and (select private.current_app_role()) is not null
    and private.sees_project_row(p.id, p.created_by)
$$;

-- For the server: one meeting with who to write to.
create function public.app_client_meeting_mail(target uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select private.client_meeting_json(m) || jsonb_build_object(
    'host_email', (select a.email from public.app_profiles a where a.id = m.host_id),
    'clients', coalesce((
      select jsonb_agg(jsonb_build_object(
        'name', coalesce(nullif(btrim(u.full_name), ''), u.email), 'email', u.email,
        'timezone', private.client_zone(u.id)
      ))
      from public.app_client_users u where u.id = any (private.project_clients(m.project_id))
    ), '[]'::jsonb)
  )
  from public.app_client_meetings m where m.id = target
$$;

-- One day before, and at 8 in the client's morning on the day. A meeting before
-- 9 in their morning gets the second one an hour ahead instead.
create function public.app_client_meeting_due()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  found jsonb;
begin
  perform pg_advisory_xact_lock(hashtext('app_client_meeting_due'));

  with people as (
    select m.*, u.id as client, u.email,
      coalesce(nullif(btrim(u.full_name), ''), u.email) as client_name,
      private.client_zone(u.id) as zone
    from public.app_client_meetings m
    join public.app_client_users u on u.id = any (private.project_clients(m.project_id))
    where m.status = 'booked' and m.starts_at > now() and m.starts_at < now() + interval '1 day'
  ), timed as (
    select p.*,
      p.starts_at - interval '1 day' as day_at,
      least(
        ((p.starts_at at time zone p.zone)::date + time '08:00') at time zone p.zone,
        p.starts_at - interval '1 hour'
      ) as morning_at
    from people p
  ), due as (
    select t.*, k.kind
    from timed t
    cross join lateral (
      select 'day' as kind where now() >= t.day_at and now() < t.morning_at and t.timed_at < t.day_at
      union all
      select 'morning' where now() >= t.morning_at and t.timed_at < t.morning_at
    ) k
  ), sent as (
    insert into public.app_client_meeting_reminders (meeting_id, client_id, kind, starts_at)
    select d.id, d.client, d.kind, d.starts_at from due d
    on conflict do nothing
    returning meeting_id, client_id, kind
  ), told as (
    insert into public.app_notifications (profile_id, kind, title, body, href)
    select d.client, 'client_meeting',
      'Meeting with ' || d.host_name || case
        when (d.starts_at at time zone d.zone)::date = (now() at time zone d.zone)::date then ' today'
        else ' tomorrow'
      end,
      private.meeting_when(d.starts_at, d.zone), private.client_page(d.project_id)
    from due d join sent s on s.meeting_id = d.id and s.client_id = d.client and s.kind = d.kind
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'kind', d.kind, 'email', d.email, 'name', d.client_name, 'timezone', d.zone,
    'project', p.id, 'project_name', p.name, 'title', d.title, 'host_name', d.host_name,
    'starts_at', d.starts_at, 'ends_at', d.ends_at, 'link', d.link, 'note', d.note
  ) order by d.starts_at), '[]'::jsonb)
  into found
  from due d
  join sent s on s.meeting_id = d.id and s.client_id = d.client and s.kind = d.kind
  join public.app_work_projects p on p.id = d.project_id;

  return found;
end;
$$;

revoke all on function
  private.client_zone(uuid),
  private.meeting_when(timestamptz, text),
  private.tell_client_meeting(uuid, text),
  private.client_meeting_json(public.app_client_meetings),
  public.app_client_meeting_save(uuid, jsonb),
  public.app_client_meeting_cancel(uuid),
  public.app_client_meeting_synced(uuid, text, text),
  public.app_client_meetings_next(uuid, timestamptz),
  public.app_project_side(uuid),
  public.app_client_meeting_mail(uuid),
  public.app_client_meeting_due()
from public, anon, authenticated;
grant execute on function
  public.app_client_meeting_save(uuid, jsonb),
  public.app_client_meeting_cancel(uuid),
  public.app_client_meetings_next(uuid, timestamptz),
  public.app_project_side(uuid)
to authenticated;
grant execute on function
  public.app_client_meeting_synced(uuid, text, text),
  public.app_client_meeting_mail(uuid),
  public.app_client_meeting_due()
to service_role;
