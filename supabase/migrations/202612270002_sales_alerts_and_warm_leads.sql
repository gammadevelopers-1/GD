-- Alerts takes the place of Today, and people we already met get their own tab, Warm leads.

alter table public.app_sales_people
  add column if not exists warm_at timestamptz,
  add column if not exists warm_from text;

alter table public.app_sales_people
  drop constraint if exists app_sales_people_warm_check,
  add constraint app_sales_people_warm_check check (
    (warm_at is null) = (warm_from is null) and warm_from in ('meeting', 'added')
  );

create index if not exists app_sales_people_warm_idx
  on public.app_sales_people (warm_at) where warm_at is not null;

-- Access

-- Whoever sees all leads already sees this tab too.
update public.app_profiles p
set tab_access = p.tab_access || jsonb_build_object('sales_warm',
  case when 'write' in (p.tab_access ->> 'sales_campaigns', p.tab_access ->> 'sales_pipeline') then 'write' else 'read' end)
where p.tab_access ?| array['sales_campaigns', 'sales_pipeline'] and not p.tab_access ? 'sales_warm';

create or replace function private.app_profile_tabs()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  other_tabs jsonb;
  sales_tabs jsonb;
begin
  select coalesce(jsonb_object_agg(t.key, t.value) filter (where t.key not like 'sales\_%'), '{}'),
         coalesce(jsonb_object_agg(t.key, t.value) filter (where t.key like 'sales\_%'), '{}')
  into other_tabs, sales_tabs
  from jsonb_each(new.tab_access) t
  where t.value in ('"read"', '"write"');

  if tg_op = 'UPDATE' and new.tab_access is not distinct from old.tab_access
    and new.sales_access is distinct from old.sales_access
  then
    -- Turned on or off from the Sales settings page.
    sales_tabs := case when new.sales_access then '{
      "sales_today": "write",
      "sales_warm": "write",
      "sales_campaigns": "write",
      "sales_pipeline": "write",
      "sales_calendar": "write",
      "sales_jobs": "write"
    }'::jsonb else '{}'::jsonb end;
  end if;

  new.tab_access := other_tabs || sales_tabs;
  new.sales_access := sales_tabs <> '{}'::jsonb;
  if not new.sales_access then
    new.sales_setup := false;
    new.sales_review := false;
  end if;
  return new;
end;
$$;

-- Warm leads

create or replace function private.sales_to_warm(target uuid, how text)
returns boolean
language plpgsql
set search_path = ''
as $$
begin
  update public.app_sales_people p
  set warm_at = now(), warm_from = how,
      temperature = case when p.temperature = 'cold' then 'warm' else p.temperature end
  where p.id = target and p.warm_at is null and p.archived_at is null;
  return found;
end;
$$;

-- A held meeting adds its lead. When that meeting is unlinked or moves to another lead, the place goes with it,
-- unless someone added the lead by hand.
create or replace function private.sales_met()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  away boolean := tg_op = 'DELETE';
begin
  if tg_op = 'UPDATE' then
    away := new.person_id <> old.person_id;
  end if;
  if old.status = 'done' and (away or new.status <> 'done') and not exists (
    select 1 from public.app_sales_meetings m where m.person_id = old.person_id and m.status = 'done'
  ) then
    update public.app_sales_people p set warm_at = null, warm_from = null
    where p.id = old.person_id and p.warm_from = 'meeting';
    if away and old.stage_before is not null then
      update public.app_sales_people p set stage = old.stage_before
      where p.id = old.person_id and p.stage = 'meeting_done' and p.archived_at is null;
      if found then
        perform private.sales_log(old.person_id, 'stage', 'Back to ' || private.sales_stage_label(old.stage_before));
      end if;
    end if;
  end if;
  if tg_op = 'UPDATE' and new.status = 'done' then
    perform private.sales_to_warm(new.person_id, 'meeting');
  end if;
  return null;
end;
$$;

drop trigger if exists app_sales_meetings_met on public.app_sales_meetings;
create trigger app_sales_meetings_met
  after update of status, person_id on public.app_sales_meetings
  for each row
  when (old.status is distinct from new.status or old.person_id is distinct from new.person_id)
  execute function private.sales_met();

drop trigger if exists app_sales_meetings_gone on public.app_sales_meetings;
create trigger app_sales_meetings_gone
  after delete on public.app_sales_meetings
  for each row when (old.status = 'done')
  execute function private.sales_met();

-- The same when the stage is moved past the meeting by hand.
create or replace function private.sales_met_by_stage()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.sales_to_warm(new.id, 'meeting');
  return null;
end;
$$;

drop trigger if exists app_sales_people_met on public.app_sales_people;
create trigger app_sales_people_met
  after update of stage on public.app_sales_people
  for each row
  when (old.stage is distinct from new.stage and new.stage in ('meeting_done', 'proposal_sent', 'won'))
  execute function private.sales_met_by_stage();

create or replace function private.sales_next_due(target uuid)
returns date
language sql
stable
set search_path = ''
as $$
  select min(s.due_on) from public.app_sales_steps s
  where s.person_id = target and s.done_at is null and s.archived_at is null;
$$;

create or replace function private.sales_due_in(due date, part text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select case part
    when 'none' then due is null
    when 'overdue' then due < private.sales_today()
    when 'today' then due = private.sales_today()
    when 'week' then due between private.sales_today() and private.sales_today() + 7
    else true
  end;
$$;

create or replace function private.sales_matches(p public.app_sales_people, f jsonb)
returns boolean
language sql
stable
set search_path = ''
as $$
  select p.archived_at is null
    and (f ->> 'warm' is null or p.warm_at is not null)
    and (f ->> 'campaign' is not null or f ->> 'search' is not null or f ->> 'warm' is not null
      or private.sales_open_campaign(p))
    and (f ->> 'profile' is null or p.profile_id = (f ->> 'profile')::uuid)
    and (f ->> 'campaign' is null or p.campaign_id = (f ->> 'campaign')::uuid)
    and (f ->> 'owner' is null or p.owner_id = (f ->> 'owner')::uuid)
    and (f ->> 'temperature' is null or p.temperature = f ->> 'temperature')
    and (f ->> 'stage' is null or p.stage = f ->> 'stage')
    and (f ->> 'overdue' is null or coalesce(private.sales_overdue(p), false))
    and case when f ->> 'follow' is null then true
      else coalesce(private.sales_due_in(private.sales_next_due(p.id), f ->> 'follow'), false) end
    and (f ->> 'search' is null or
      (p.full_name || ' ' || p.company || ' ' || coalesce(p.linkedin_key, '') || ' ' || p.job_title)
        ilike '%' || replace(replace(replace(f ->> 'search', '\', '\\'), '%', '\%'), '_', '\_') || '%');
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
    'companyLinkedinUrl', p.company_linkedin_url, 'companyWebsite', p.company_website,
    'callPrep', p.call_prep, 'starred', p.starred_at is not null,
    'starBy', private.sales_name(p.star_by), 'starChangedAt', p.star_changed_at,
    'profileId', p.profile_id, 'campaignId', p.campaign_id, 'ownerId', p.owner_id,
    'lastMessageOn', p.last_message_on, 'proposalSentOn', p.proposal_sent_on,
    'wonOn', p.won_on, 'lostOn', p.lost_on, 'missing', private.sales_missing(p),
    'shareToken', p.share_token, 'warm', p.warm_at is not null
  );
$$;

-- The ones to follow up first are on top.
create or replace function public.app_sales_warm_leads(
  filters jsonb default '{}'::jsonb, skip integer default 0, take integer default 50
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  every jsonb := filters || '{"warm": "yes"}';
begin
  perform private.require_sales('sales_warm');
  return jsonb_build_object(
    'total', (select count(*) from public.app_sales_people p where p.warm_at is not null and private.sales_matches(p, every)),
    'overdue', (
      select count(*) from public.app_sales_people p
      where p.warm_at is not null and private.sales_matches(p, every || '{"follow": "overdue"}')
    ),
    'rows', coalesce((
      select jsonb_agg(
        private.sales_person_json(p) || jsonb_build_object(
          'lastMeeting', (
            select jsonb_build_object('id', m.id, 'startsAt', m.starts_at)
            from public.app_sales_meetings m
            where m.person_id = p.id and m.status = 'done'
            order by m.starts_at desc limit 1
          ),
          'next', (
            select private.sales_step_json(s) from public.app_sales_steps s
            where s.person_id = p.id and s.done_at is null and s.archived_at is null
            order by s.due_on nulls last, s.created_at limit 1
          )
        ) order by hit.place)
      from (
        select x.id, row_number() over (order by x.due nulls last, x.met desc nulls last, x.warm_at desc, x.id) as place
        from (
          select p.id, p.warm_at, private.sales_next_due(p.id) as due, (
            select max(m.starts_at) from public.app_sales_meetings m where m.person_id = p.id and m.status = 'done'
          ) as met
          from public.app_sales_people p
          where p.warm_at is not null and private.sales_matches(p, every)
        ) x
        order by place
        offset greatest(skip, 0) limit least(greatest(take, 1), 200)
      ) hit
      join public.app_sales_people p on p.id = hit.id
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.app_sales_set_warm(target uuid, turn_on boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  changed boolean;
begin
  perform private.require_sales('write');
  if not exists (select 1 from public.app_sales_people p where p.id = target and p.archived_at is null) then
    raise exception 'This person is no longer here.' using errcode = 'P0001';
  end if;
  if turn_on then
    changed := private.sales_to_warm(target, 'added');
  else
    update public.app_sales_people p set warm_at = null, warm_from = null
    where p.id = target and p.warm_at is not null;
    changed := found;
  end if;
  if changed then
    perform private.sales_log(target, 'stage',
      case when turn_on then 'Added to Warm leads by ' else 'Removed from Warm leads by ' end
        || coalesce(private.actor_name(), 'the team'));
  end if;
end;
$$;

-- Someone we met who was not a lead yet: the person, the notes and the first follow up in one go.
create or replace function public.app_sales_add_warm(person jsonb, notes jsonb default null, due_on date default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  p public.app_sales_people;
begin
  perform private.require_sales('write');
  p := private.sales_save_person(null, person);
  perform private.sales_to_warm(p.id, 'added');
  update public.app_sales_people x set stage = 'meeting_done' where x.id = p.id and private.sales_rank(x.stage) < 7;
  if jsonb_typeof(app_sales_add_warm.notes) = 'object' then
    update public.app_sales_people x
    set notes = app_sales_add_warm.notes, notes_rev = x.notes_rev + 1, notes_by = me, notes_at = now()
    where x.id = p.id;
  end if;
  if due_on is not null then
    insert into public.app_sales_steps (person_id, title, side, owner_id, due_on, created_by)
    values (p.id, 'Follow up', 'ours', me, app_sales_add_warm.due_on, me);
  end if;
  return p.id;
end;
$$;

-- The person who gets the lead hears about it.
create or replace function public.app_sales_set_owner(target uuid, new_owner uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  name text;
begin
  perform private.require_sales('write');
  if new_owner is null or not private.in_sales(new_owner) then
    raise exception 'That person does not have access to Sales.' using errcode = 'P0001';
  end if;
  update public.app_sales_people p set owner_id = new_owner
  where p.id = target and p.archived_at is null and p.owner_id is distinct from new_owner
  returning coalesce(nullif(p.full_name, ''), 'A lead') into name;
  if name is not null then
    perform private.sales_log(target, 'owner', 'Owner is now ' || private.sales_name(new_owner));
    perform private.sales_tell(array[new_owner], 'sales_step', name || ' is your lead now', null, '/sales/people/' || target);
  end if;
end;
$$;

-- Alerts

-- The Super Admin sees everyone's. Everyone else only sees their own.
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
  perform private.require_sales('sales_today');
  perform private.sales_wake();
  only_mine := only_mine or not exists (
    select 1 from public.app_profiles p where p.id = me and p.role = 'owner'
  );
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
        and (not only_mine or me in (m.host_id, m.booked_by, p.owner_id))
    ), '[]'::jsonb),
    'reschedule', coalesce((
      select jsonb_agg(private.sales_card(p) || jsonb_build_object('missedAt', m.starts_at)
        order by m.starts_at desc nulls last, p.stage_at desc)
      from public.app_sales_people p
      left join lateral (
        select x.* from public.app_sales_meetings x
        where x.person_id = p.id and x.status = 'no_show'
        order by x.starts_at desc limit 1
      ) m on true
      where p.archived_at is null and p.stage = 'reschedule' and not private.sales_upcoming(p.id)
        and (not only_mine or me in (m.host_id, m.booked_by, p.owner_id))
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

-- For the light in the menu and the pop up before a meeting. Small, because every page asks for it.
create or replace function public.app_sales_soon()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'timezone', s.timezone, 'remindMinutes', s.remind_minutes,
    'meetings', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', m.id, 'name', p.full_name, 'startsAt', m.starts_at, 'endsAt', m.ends_at,
        'mine', coalesce((select auth.uid()) = any(private.sales_meeting_people(m)), false)
      ) order by m.starts_at)
      from public.app_sales_meetings m
      join public.app_sales_people p on p.id = m.person_id and p.archived_at is null
      where m.status = 'booked' and m.ends_at > now() and m.starts_at < now() + interval '2 days'
        and ((select auth.uid()) = any(private.sales_meeting_people(m)) or exists (
          select 1 from public.app_profiles o where o.id = (select auth.uid()) and o.role = 'owner'
        ))
    ), '[]'::jsonb)
  )
  from public.app_sales_settings s
  where s.id and private.can_see('sales_today');
$$;

-- Whoever has the lead hears about the meeting too, not only the host and who booked it.
do $$
declare
  code text := pg_get_functiondef('public.app_sales_reminders()'::regprocedure);
  before constant text := 'private.sales_tell(array[m.host_id, m.booked_by], ''sales_meeting_soon''';
begin
  if position(before in code) = 0 then
    raise exception 'The meeting reminder is not where it was.';
  end if;
  execute replace(code, before, 'private.sales_tell(private.sales_meeting_people(m), ''sales_meeting_soon''');
end;
$$;

revoke all on function
  private.sales_to_warm(uuid, text),
  private.sales_met(),
  private.sales_met_by_stage(),
  private.sales_next_due(uuid),
  private.sales_due_in(date, text)
from public;

revoke all on function
  public.app_sales_warm_leads(jsonb, integer, integer),
  public.app_sales_set_warm(uuid, boolean),
  public.app_sales_add_warm(jsonb, jsonb, date),
  public.app_sales_soon()
from public, anon, service_role;
grant execute on function
  public.app_sales_warm_leads(jsonb, integer, integer),
  public.app_sales_set_warm(uuid, boolean),
  public.app_sales_add_warm(jsonb, jsonb, date),
  public.app_sales_soon()
to authenticated;

-- Changing anything in Sales needs Write, and a list needs its own tab. Some functions were written again without that.
do $$
declare
  item record;
  plain constant text := 'private.require_sales()';
begin
  for item in
    select p.oid, case p.proname
        when 'app_sales_board' then 'sales_pipeline'
        when 'app_sales_leads' then 'sales_campaigns sales_pipeline'
        when 'app_sales_campaign_list' then 'sales_campaigns'
        when 'app_sales_calendar' then 'sales_calendar'
        when 'app_sales_job_list' then 'sales_jobs'
        else 'write'
      end as need
    from pg_catalog.pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname like 'app\_sales\_%'
      and position(plain in p.prosrc) > 0
      and (p.provolatile = 'v' or p.proname in (
        'app_sales_board', 'app_sales_leads', 'app_sales_campaign_list', 'app_sales_calendar', 'app_sales_job_list'
      ))
  loop
    execute replace(pg_get_functiondef(item.oid), plain, format('private.require_sales(%L)', item.need));
  end loop;
end;
$$;

-- People we met before today

update public.app_sales_people p
set warm_from = 'meeting', warm_at = coalesce((
      select max(m.ends_at) from public.app_sales_meetings m where m.person_id = p.id and m.status = 'done'
    ), p.stage_at, now()),
    temperature = case when p.temperature = 'cold' then 'warm' else p.temperature end
where p.warm_at is null and p.archived_at is null and (
  p.stage in ('meeting_done', 'proposal_sent', 'won')
  or exists (select 1 from public.app_sales_meetings m where m.person_id = p.id and m.status = 'done')
);
