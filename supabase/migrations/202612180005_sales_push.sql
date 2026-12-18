-- Phone and browser notifications. One row per signed in device, and only the people a change affects are told.

create table if not exists public.app_push_devices (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.app_profiles(id) on delete cascade,
  session_id uuid not null,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now(),
  seen_at timestamptz not null default now(),
  constraint app_push_devices_endpoint check (endpoint like 'https://%' and char_length(endpoint) <= 2000),
  constraint app_push_devices_keys check (char_length(p256dh) between 1 and 200 and char_length(auth) between 1 and 100)
);

create index if not exists app_push_devices_profile_idx on public.app_push_devices (profile_id);

alter table public.app_push_devices enable row level security;
revoke all on table public.app_push_devices from public, anon, authenticated, service_role;

-- What is already in the bell stays there and is not sent to phones.
alter table public.app_notifications add column if not exists pushed_at timestamptz;
update public.app_notifications set pushed_at = now() where pushed_at is null;

create index if not exists app_notifications_to_push_idx
  on public.app_notifications (created_at) where pushed_at is null;

-- A message that did not get through, kept for the next run and only for the device that missed it.
create table if not exists public.app_push_retries (
  notification_id uuid not null references public.app_notifications(id) on delete cascade,
  device_id uuid not null references public.app_push_devices(id) on delete cascade,
  primary key (notification_id, device_id)
);

alter table public.app_push_retries enable row level security;
revoke all on table public.app_push_retries from public, anon, authenticated, service_role;

create or replace function public.app_push_save(endpoint text, p256dh text, auth text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  login uuid := nullif((select auth.jwt()) ->> 'session_id', '')::uuid;
begin
  if login is null or not exists (
    select 1 from public.app_profiles p where p.id = me and p.is_active and p.archived_at is null
  ) then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;

  insert into public.app_push_devices as d (profile_id, session_id, endpoint, p256dh, auth)
  values (me, login, app_push_save.endpoint, app_push_save.p256dh, app_push_save.auth)
  on conflict on constraint app_push_devices_endpoint_key do update
  set profile_id = excluded.profile_id, session_id = excluded.session_id,
      p256dh = excluded.p256dh, auth = excluded.auth, seen_at = now();

  -- One login is one browser, so an older address of the same login is out of date.
  delete from public.app_push_devices d
  where d.session_id = login and d.endpoint <> app_push_save.endpoint;

  delete from public.app_push_devices d
  where d.profile_id = me and d.id not in (
    select k.id from public.app_push_devices k where k.profile_id = me order by k.seen_at desc limit 10
  );
end;
$$;

create or replace function public.app_push_remove(endpoint text)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.app_push_devices d
  where d.endpoint = app_push_remove.endpoint and d.profile_id = (select auth.uid());
$$;

-- A device only counts while its login is still open, so signing out stops its notifications.
create or replace function public.app_push_devices_of(target uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', d.id, 'endpoint', d.endpoint, 'p256dh', d.p256dh, 'auth', d.auth)), '[]'::jsonb)
  from public.app_push_devices d
  join public.app_profiles p on p.id = d.profile_id and p.is_active and p.archived_at is null
  join auth.sessions s on s.id = d.session_id and s.user_id = d.profile_id
  where d.profile_id = target and (s.not_after is null or s.not_after > now());
$$;

-- Marks and returns in one statement, so two runs never send the same one twice.
create or replace function public.app_push_claim(kinds text[])
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  found jsonb;
begin
  delete from public.app_push_devices d
  where not exists (select 1 from auth.sessions s where s.id = d.session_id);

  with taken as (
    update public.app_notifications n set pushed_at = now()
    where n.pushed_at is null
    returning n.*
  ), missed as (
    delete from public.app_push_retries x returning x.notification_id, x.device_id
  ), waiting as (
    select t.id, t.profile_id, t.kind, t.title, t.body, t.href, t.created_at, t.read_at,
      public.app_push_devices_of(t.profile_id) as devices
    from taken t
    union all
    select n.id, n.profile_id, n.kind, n.title, n.body, n.href, n.created_at, n.read_at,
      (select coalesce(jsonb_agg(d.item), '[]'::jsonb)
        from jsonb_array_elements(public.app_push_devices_of(n.profile_id)) d(item)
        join missed x on x.notification_id = n.id and x.device_id = (d.item ->> 'id')::uuid)
    from public.app_notifications n
    where n.id in (select x.notification_id from missed x)
  ), ready as (
    select w.* from waiting w
    where w.kind = any(app_push_claim.kinds) and w.read_at is null
      and w.created_at > now() - interval '1 hour'
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id, 'kind', r.kind, 'title', r.title, 'body', r.body, 'href', r.href, 'devices', r.devices
  ) order by r.created_at), '[]'::jsonb)
  into found
  from ready r where r.devices <> '[]'::jsonb;

  return found;
end;
$$;

create or replace function public.app_push_retry(missed jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.app_push_retries (notification_id, device_id)
  select n.id, d.id
  from jsonb_array_elements(app_push_retry.missed) m(item)
  join public.app_notifications n on n.id = (m.item ->> 'news')::uuid
  join public.app_push_devices d on d.id = (m.item ->> 'device')::uuid
  on conflict do nothing;
$$;

create or replace function public.app_push_drop(targets uuid[])
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.app_push_devices d where d.id = any(targets);
$$;

-- The host, whoever booked it, and the person who owns the lead.
create or replace function private.sales_meeting_people(m public.app_sales_meetings)
returns uuid[]
language sql
stable
set search_path = ''
as $$
  select array[m.host_id, m.booked_by, (select p.owner_id from public.app_sales_people p where p.id = m.person_id)];
$$;

create or replace function private.sales_tell(recipients uuid[], event_kind text, title text, body text, href text)
returns void
language sql
set search_path = ''
as $$
  select private.deliver_notification(
    array(
      select distinct r
      from unnest(recipients) r
      where private.in_sales(r) and r is distinct from (select auth.uid())
    ),
    event_kind, left(title, 160), left(body, 600), href
  );
$$;

drop function if exists private.sales_team();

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
  select coalesce(nullif(p.full_name, ''), 'a lead') into name from public.app_sales_people p where p.id = m.person_id;
  perform private.sales_log(m.person_id, 'meeting',
    'Meeting moved to ' || private.sales_day(slot_start) || case when by_google then ' in Google Calendar' else '' end, reason, m.id);
  perform private.sales_tell(private.sales_meeting_people(m), 'sales_meeting', 'Meeting with ' || name || ' moved',
    'Now ' || private.sales_day(slot_start), '/sales/meetings/' || m.id);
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
  back text;
begin
  update public.app_sales_meetings x set status = new_status, cancel_reason = nullif(btrim(reason), '')
  where x.id = target returning * into m;
  if new_status = 'cancelled' and not private.sales_upcoming(m.person_id)
     and coalesce(m.stage_before, 'replied') <> 'meeting_booked' then
    update public.app_sales_people p set stage = coalesce(m.stage_before, 'replied')
    where p.id = m.person_id and p.stage = 'meeting_booked'
    returning p.stage into back;
  end if;
  select coalesce(nullif(p.full_name, ''), 'A lead') into name from public.app_sales_people p where p.id = m.person_id;
  perform private.sales_log(m.person_id, 'meeting', title, reason, m.id);
  if back is not null then
    perform private.sales_log(m.person_id, 'stage', 'Back to ' || private.sales_stage_label(back) || ', meeting cancelled', null, m.id);
  end if;
  perform private.sales_tell(private.sales_meeting_people(m), 'sales_meeting',
    case new_status when 'no_show' then name || ' did not show up' else 'Meeting with ' || name || ' cancelled' end,
    private.sales_day(m.starts_at), '/sales/people/' || m.person_id);
  return m;
end;
$$;

create or replace function private.sales_finish(target uuid)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  m public.app_sales_meetings;
  name text;
begin
  update public.app_sales_meetings x
  set status = 'done', saved_at = now(), saved_by = (select auth.uid())
  where x.id = target and x.status in ('booked', 'no_show') and x.starts_at <= now()
  returning * into m;
  if m.id is null then
    return false;
  end if;

  update public.app_sales_people p set stage = 'meeting_done'
  where p.id = m.person_id and private.sales_rank(p.stage) between 1 and 6;
  perform private.sales_log(m.person_id, 'meeting', left('Meeting done, marked by ' || coalesce(private.actor_name(), 'the team'), 300), null, m.id);
  select coalesce(nullif(p.full_name, ''), 'a lead') into name from public.app_sales_people p where p.id = m.person_id;
  perform private.sales_tell(private.sales_meeting_people(m), 'sales_meeting', 'Meeting with ' || name || ' done',
    'Marked by ' || coalesce(private.actor_name(), 'the team'), '/sales/meetings/' || m.id);
  return true;
end;
$$;

create or replace function public.app_sales_book(
  target uuid,
  person jsonb,
  slot_start timestamptz,
  slot_end timestamptz,
  brief jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.app_sales_people;
  m public.app_sales_meetings;
begin
  perform private.require_sales();
  if slot_end <= slot_start or slot_end > slot_start + interval '8 hours' then
    raise exception 'Pick a length up to 8 hours.' using errcode = 'P0001';
  end if;
  perform private.sales_check_slot(slot_start, slot_end);

  p := private.sales_save_person(target, person);
  if private.sales_upcoming(p.id) then
    raise exception '% already has a meeting booked. Reschedule that one.', coalesce(nullif(p.full_name, ''), 'This lead') using errcode = 'P0001';
  end if;

  insert into public.app_sales_meetings (person_id, starts_at, ends_at, host_id, booked_by, context, brief)
  select p.id, slot_start, slot_end, s.host_id, (select auth.uid()), private.sales_context(p),
    case when jsonb_typeof(app_sales_book.brief) = 'object' then app_sales_book.brief else '{"type":"doc","content":[]}'::jsonb end
  from public.app_sales_settings s where s.id
  returning * into m;

  update public.app_sales_meetings set stage_before = p.stage where id = m.id returning * into m;
  if private.sales_rank(p.stage) < 6 then
    update public.app_sales_people set stage = 'meeting_booked' where id = p.id;
  end if;

  perform private.sales_log(p.id, 'meeting', 'Meeting booked for ' || private.sales_day(slot_start), null, m.id);
  perform private.sales_tell(private.sales_meeting_people(m), 'sales_meeting', 'Meeting booked with ' || coalesce(nullif(p.full_name, ''), 'a lead'),
    private.sales_day(slot_start), '/sales/meetings/' || m.id);
  return private.sales_meeting_json(m);
end;
$$;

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
  total integer;
  lines text;
  only_one boolean;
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
    select coalesce(nullif(p.full_name, ''), 'a lead') into name from public.app_sales_people p where p.id = m.person_id;
    perform private.sales_tell(array[m.host_id, m.booked_by], 'sales_meeting_soon',
      'Meeting with ' || name || ' at ' || to_char(m.starts_at at time zone s.timezone, 'FMHH12:MI AM'),
      'Read the context before you join.', '/sales/meetings/' || m.id);
    soon := soon || jsonb_build_array(private.sales_meeting_json(m) || jsonb_build_object('hostId', m.host_id));
  end loop;

  -- Asked after the meeting and once more the next day. After that it only waits on Today.
  for m in
    update public.app_sales_meetings x set notes_reminded_at = now()
    where x.status = 'booked' and x.ends_at <= now() - interval '15 minutes'
      and x.ends_at > now() - interval '2 days'
      and (x.notes_reminded_at is null or x.notes_reminded_at <= now() - interval '24 hours')
    returning x.*
  loop
    select coalesce(nullif(p.full_name, ''), 'a lead') into name from public.app_sales_people p where p.id = m.person_id;
    perform private.sales_tell(array[m.host_id, m.booked_by], 'sales_notes_due', 'Was the meeting with ' || name || ' held?',
      'Mark it done or no show.', '/sales/meetings/' || m.id);
    notes := notes || jsonb_build_array(private.sales_meeting_json(m) || jsonb_build_object('hostId', m.host_id));
  end loop;

  if s.digest_on is distinct from today and to_char(now() at time zone s.timezone, 'HH24:MI') >= s.digest_time then
    update public.app_sales_settings set digest_on = today where id;

    -- Due today goes to the step owner, a follow up to the lead owner too. Overdue, or promised by them, also reaches the host.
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
            when d.kind = 'follow_up' then array[d.owner_id, d.lead_owner]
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
        (select count(*) from told t join public.app_sales_steps st on st.id = t.id
          where t.profile_id = pr.id and st.kind = 'follow_up') as follow_ups,
        coalesce((select g.total from messages g where g.profile_id = pr.id), 0) as messages
      from public.app_profiles pr
      join auth.users u on u.id = pr.id
      where private.in_sales(pr.id)
        and (exists (select 1 from told t where t.profile_id = pr.id) or exists (select 1 from messages g where g.profile_id = pr.id))
    loop
      total := jsonb_array_length(who.steps);
      only_one := total = 1 and who.messages = 0;

      -- Names the first four, so the phone already says who to follow up.
      select string_agg(coalesce(nullif(x.item ->> 'name', ''), 'A lead') || ': ' || (x.item ->> 'title')
        || coalesce(' (' || nullif(x.item ->> 'parent', '') || ')', ''), E'\n' order by x.place)
      into lines
      from jsonb_array_elements(who.steps) with ordinality x(item, place)
      where x.place <= 4;

      perform private.sales_tell(array[who.id], 'sales_follow_up',
        case when only_one then case when who.late > 0 then 'Overdue' else 'Due today' end
        else 'Today: ' || concat_ws(', ',
          case who.follow_ups when 0 then null when 1 then '1 follow up' else who.follow_ups || ' follow ups' end,
          case total - who.follow_ups when 0 then null when 1 then '1 action item'
            else (total - who.follow_ups) || ' action items' end,
          case when who.late > 0 then who.late || ' overdue' end,
          case who.messages when 0 then null when 1 then '1 message to send' else who.messages || ' messages to send' end) end,
        lines || case when total > 4 then E'\nand ' || (total - 4) || ' more' else '' end,
        case when only_one then '/sales/people/' || (who.steps -> 0 ->> 'personId') else '/sales' end);
      digest := digest || jsonb_build_array(jsonb_build_object(
        'name', who.name, 'email', who.email, 'steps', who.steps, 'late', who.late, 'followUps', who.follow_ups, 'messages', who.messages));
    end loop;
  end if;

  return jsonb_build_object('soon', soon, 'notes', notes, 'digest', digest, 'timezone', s.timezone);
end;
$$;

revoke all on function private.sales_meeting_people(public.app_sales_meetings) from public;

revoke all on function public.app_push_save(text, text, text) from public, anon, service_role;
grant execute on function public.app_push_save(text, text, text) to authenticated;
revoke all on function public.app_push_remove(text) from public, anon, service_role;
grant execute on function public.app_push_remove(text) to authenticated;

revoke all on function public.app_push_devices_of(uuid) from public, anon, authenticated;
grant execute on function public.app_push_devices_of(uuid) to service_role;
revoke all on function public.app_push_claim(text[]) from public, anon, authenticated;
grant execute on function public.app_push_claim(text[]) to service_role;
revoke all on function public.app_push_retry(jsonb) from public, anon, authenticated;
grant execute on function public.app_push_retry(jsonb) to service_role;
revoke all on function public.app_push_drop(uuid[]) from public, anon, authenticated;
grant execute on function public.app_push_drop(uuid[]) to service_role;
