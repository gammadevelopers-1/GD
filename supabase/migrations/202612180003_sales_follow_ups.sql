-- Sales step 5, follow ups: ticking one of our action items plans the next follow up
-- from an editable list of days, and any lead can have a reminder on a date.

alter table public.app_sales_settings
  add column if not exists follow_days integer[] not null default '{2,7,12,30}';

alter table public.app_sales_settings
  drop constraint if exists app_sales_settings_follow_days_check,
  add constraint app_sales_settings_follow_days_check check (cardinality(follow_days) <= 12);

alter table public.app_sales_steps
  add column if not exists kind text not null default 'task',
  add column if not exists follow_number integer,
  add column if not exists after_step uuid references public.app_sales_steps(id) on delete set null;

alter table public.app_sales_steps
  drop constraint if exists app_sales_steps_kind_check,
  add constraint app_sales_steps_kind_check check (
    kind in ('task', 'reminder', 'follow_up') and (kind = 'follow_up') = (follow_number is not null)
  );

-- A lead has one follow up waiting at a time.
create unique index if not exists app_sales_steps_one_follow_up
  on public.app_sales_steps (person_id)
  where kind = 'follow_up' and done_at is null and archived_at is null;

create index if not exists app_sales_steps_after_idx
  on public.app_sales_steps (after_step) where after_step is not null;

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
    'nextStepKind', (
      select s.kind from public.app_sales_steps s
      where s.person_id = p.id and s.done_at is null and s.archived_at is null and s.due_on is not null
      order by s.due_on, s.created_at limit 1
    ),
    'meeting', (
      select jsonb_build_object('id', m.id, 'startsAt', m.starts_at, 'endsAt', m.ends_at)
      from public.app_sales_meetings m
      where m.person_id = p.id and m.status = 'booked'
      order by m.starts_at limit 1
    )
  );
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
    'doneAt', s.done_at, 'name', p.full_name, 'company', p.company,
    'kind', s.kind, 'number', s.follow_number
  )
  from public.app_sales_people p where p.id = s.person_id;
$$;

create or replace function private.sales_follow_ends(stage text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select stage in ('won', 'lost', 'nurture', 'dormant');
$$;

-- Plans the follow up that comes after a ticked step. Returns it, or null when there is none.
create or replace function private.sales_plan_follow_up(s public.app_sales_steps)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  p public.app_sales_people;
  days integer[];
  n integer := coalesce(s.follow_number, 0) + 1;
  today date := private.sales_today();
  due date;
  made public.app_sales_steps;
begin
  if s.kind = 'reminder' or s.side <> 'ours' then
    return null;
  end if;
  select * into p from public.app_sales_people x where x.id = s.person_id and x.archived_at is null for update;
  if p.id is null or private.sales_follow_ends(p.stage) or exists (
    select 1 from public.app_sales_steps x
    where x.person_id = p.id and x.kind = 'follow_up' and x.done_at is null and x.archived_at is null
  ) then
    return null;
  end if;

  select x.follow_days into days from public.app_sales_settings x where x.id;
  if n > cardinality(days) then
    return null;
  end if;
  -- A late follow up pushes the next one back, so two never land close together.
  due := case when n = 1 then today + days[1]
    else greatest(coalesce(s.due_on, today), today) + days[n] - days[n - 1] end;

  insert into public.app_sales_steps
    (person_id, meeting_id, title, side, owner_id, due_on, created_by, kind, follow_number, after_step)
  values (s.person_id, s.meeting_id, 'Follow up ' || n, 'ours', coalesce(s.owner_id, (select auth.uid())), due,
    (select auth.uid()), 'follow_up', n, s.id)
  returning * into made;
  perform private.sales_log(made.person_id, 'step',
    made.title || ' planned for ' || to_char(made.due_on, 'DD Mon'), null, made.meeting_id);
  return private.sales_step_json(made);
end;
$$;

-- The answer carries the next follow up, so the return type changes.
drop function if exists public.app_sales_tick_step(uuid, boolean);
create function public.app_sales_tick_step(target uuid, done boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.app_sales_steps;
  next jsonb;
begin
  perform private.require_sales();
  select * into s from public.app_sales_steps x where x.id = target and x.archived_at is null;
  if s.id is null then
    raise exception 'This action item is no longer here.' using errcode = 'P0001';
  end if;
  perform 1 from public.app_sales_people p where p.id = s.person_id for update;

  -- Opening a step again takes back the follow up its tick planned.
  if not done then
    update public.app_sales_steps x set archived_at = now()
    where x.person_id = s.person_id and x.kind = 'follow_up' and x.id <> target
      and x.done_at is null and x.archived_at is null
      and (x.after_step = target or s.kind = 'follow_up')
      and exists (select 1 from public.app_sales_steps y where y.id = target and y.done_at is not null);
  end if;

  update public.app_sales_steps x
  set done_at = case when done then now() end, done_by = case when done then (select auth.uid()) end
  where x.id = target and x.archived_at is null and (x.done_at is null) = done
  returning * into s;
  if s.id is null then
    return jsonb_build_object('next', null, 'last', false);
  end if;
  perform private.sales_log(s.person_id, 'step',
    left(case when done then 'Done: ' else 'Opened again: ' end || s.title, 300), null, s.meeting_id);
  if done then
    next := private.sales_plan_follow_up(s);
  end if;
  return jsonb_build_object('next', next, 'last', done and s.kind = 'follow_up' and next is null);
end;
$$;

create or replace function public.app_sales_remind(
  person_id uuid, on_date date, title text default null, meeting_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  made public.app_sales_steps;
begin
  perform private.require_sales();
  if on_date is null then
    raise exception 'Pick a date.' using errcode = 'P0001';
  end if;
  if on_date < private.sales_today() then
    raise exception 'Pick today or a later date.' using errcode = 'P0001';
  end if;
  if not exists (
    select 1 from public.app_sales_people p where p.id = app_sales_remind.person_id and p.archived_at is null
  ) then
    raise exception 'This lead is no longer here.' using errcode = 'P0001';
  end if;
  if not exists (
    select 1 from public.app_sales_meetings m
    where m.id = app_sales_remind.meeting_id and m.person_id = app_sales_remind.person_id
  ) then
    meeting_id := null;
  end if;
  insert into public.app_sales_steps (person_id, meeting_id, title, side, owner_id, due_on, created_by, kind)
  values (app_sales_remind.person_id, app_sales_remind.meeting_id, left(coalesce(nullif(btrim(app_sales_remind.title), ''), 'Get back to them'), 300),
    'ours', me, on_date, me, 'reminder')
  returning * into made;
  perform private.sales_log(made.person_id, 'step',
    left('Reminder for ' || to_char(made.due_on, 'DD Mon YYYY') || ': ' || made.title, 300), null, made.meeting_id);
  return private.sales_step_json(made);
end;
$$;

-- No more follow ups once a lead is won, lost, parked or dormant, whichever way the stage was changed.
create or replace function private.sales_stop_follow_ups()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.app_sales_steps s set archived_at = now()
  where s.person_id = new.id and s.kind = 'follow_up' and s.done_at is null and s.archived_at is null;
  return null;
end;
$$;

drop trigger if exists app_sales_people_follow_ups on public.app_sales_people;
create trigger app_sales_people_follow_ups
  after update of stage on public.app_sales_people
  for each row
  when (old.stage is distinct from new.stage and private.sales_follow_ends(new.stage))
  execute function private.sales_stop_follow_ups();

create or replace function public.app_sales_save_follow_days(days integer[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  clean integer[];
begin
  perform private.require_sales('setup');
  select coalesce(array_agg(distinct d order by d), '{}') into clean from unnest(days) d where d is not null;
  if cardinality(clean) > 12 then
    raise exception 'Up to 12 follow ups.' using errcode = 'P0001';
  end if;
  if exists (select 1 from unnest(clean) d where d < 1 or d > 365) then
    raise exception 'Use days between 1 and 365.' using errcode = 'P0001';
  end if;
  update public.app_sales_settings set follow_days = clean, updated_at = now() where id;
end;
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
        'jobsRanAt', s.jobs_ran_at, 'notifyEmails', to_jsonb(s.notify_emails),
        'followDays', to_jsonb(s.follow_days)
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
          'industry', x.industry, 'offer', x.offer, 'color', x.color, 'archived', x.archived_at is not null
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
    'steps', coalesce((
      select jsonb_agg(private.sales_step_json(s) order by s.due_on, s.created_at)
      from public.app_sales_steps s
      join public.app_sales_people p on p.id = s.person_id and p.archived_at is null
      cross join (select x.timezone from public.app_sales_settings x where x.id) z
      where s.done_at is null and s.archived_at is null
        and s.due_on >= (from_at at time zone z.timezone)::date
        and s.due_on <= (to_at at time zone z.timezone)::date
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
      select jsonb_agg(private.sales_step_json(s) order by s.due_on nulls last, s.created_at)
      from public.app_sales_steps s
      join public.app_sales_people p on p.id = s.person_id and p.archived_at is null
      where s.done_at is null and s.archived_at is null and (s.due_on is null or s.due_on <= today + 7)
        and (not only_mine or s.owner_id = me or ((s.side = 'theirs' or s.kind = 'follow_up') and p.owner_id = me))
    ), '[]'::jsonb),
    'messages', coalesce((
      select jsonb_agg(private.sales_card(p) order by p.next_message_on, p.full_name)
      from (
        select * from public.app_sales_people p
        where p.archived_at is null and p.next_message_on <= today
          and (not only_mine or p.owner_id = me) and private.sales_open_campaign(p)
        order by p.next_message_on, p.full_name limit 100
      ) p
    ), '[]'::jsonb),
    'messagesTotal', (
      select count(*) from public.app_sales_people p
      where p.archived_at is null and p.next_message_on <= today
        and (not only_mine or p.owner_id = me) and private.sales_open_campaign(p)
    )
  );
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
      'Meeting with ' || name || ' at ' || to_char(m.starts_at at time zone s.timezone, 'FMHH12:MI AM'),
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
      perform private.sales_tell(array[who.id], 'sales_follow_up',
        concat_ws(', ',
          case who.follow_ups when 0 then null when 1 then '1 follow up' else who.follow_ups || ' follow ups' end,
          case jsonb_array_length(who.steps) - who.follow_ups when 0 then null when 1 then '1 action item'
            else (jsonb_array_length(who.steps) - who.follow_ups) || ' action items' end,
          case when who.late > 0 then who.late || ' overdue' end,
          case who.messages when 0 then null when 1 then '1 message to send' else who.messages || ' messages to send' end),
        null, '/sales');
      digest := digest || jsonb_build_array(jsonb_build_object(
        'name', who.name, 'email', who.email, 'steps', who.steps, 'late', who.late, 'followUps', who.follow_ups, 'messages', who.messages));
    end loop;
  end if;

  return jsonb_build_object('soon', soon, 'notes', notes, 'digest', digest, 'timezone', s.timezone);
end;
$$;

revoke all on function private.sales_follow_ends(text) from public;
revoke all on function private.sales_plan_follow_up(public.app_sales_steps) from public;
revoke all on function private.sales_stop_follow_ups() from public;

revoke all on function public.app_sales_tick_step(uuid, boolean) from public, anon, service_role;
grant execute on function public.app_sales_tick_step(uuid, boolean) to authenticated;

revoke all on function public.app_sales_remind(uuid, date, text, uuid) from public, anon, service_role;
grant execute on function public.app_sales_remind(uuid, date, text, uuid) to authenticated;

revoke all on function public.app_sales_save_follow_days(integer[]) from public, anon, service_role;
grant execute on function public.app_sales_save_follow_days(integer[]) to authenticated;
