-- Sales after a meeting: how it went, what comes next, no shows, reminders, and who sees which lead.

-- No show is a label on the lead, the stage stays Meeting.

drop trigger if exists app_sales_people_missed on public.app_sales_people;
drop function if exists private.sales_missed();

update public.app_sales_people p set stage = 'meeting_booked' where p.stage = 'reschedule';
update public.app_sales_meetings m set stage_before = 'meeting_booked' where m.stage_before = 'reschedule';

alter table public.app_sales_people
  drop constraint if exists app_sales_people_stage_check,
  add constraint app_sales_people_stage_check check (stage in (
    'sourced', 'request_sent', 'connected', 'messaged', 'replied', 'meeting_booked',
    'meeting_done', 'proposal_sent', 'won', 'lost', 'nurture', 'dormant'
  )),
  add column if not exists hot_told_at timestamptz;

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
  select case stage when 'meeting_booked' then 'Meeting'
    else upper(left(stage, 1)) || replace(substr(stage, 2), '_', ' ') end;
$$;

-- Columns

alter table public.app_sales_meetings
  add column if not exists deal text check (deal in ('client', 'partnership')),
  add column if not exists discussed jsonb not null default '{"type":"doc","content":[]}'
    check (jsonb_typeof(discussed) = 'object' and pg_column_size(discussed) <= 400000),
  add column if not exists needs text not null default '' check (char_length(needs) <= 2000),
  add column if not exists asked text[] not null default '{}'
    check (asked <@ array['portfolio', 'brochure', 'pricing', 'details', 'other']),
  add column if not exists asked_other text not null default '' check (char_length(asked_other) <= 120),
  add column if not exists send_to text
    check (send_to ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' and char_length(send_to) <= 254),
  add column if not exists video_url text check (video_url ~ '^https?://' and char_length(video_url) <= 1000),
  add column if not exists result_at timestamptz,
  add column if not exists result_by uuid references public.app_profiles(id) on delete set null,
  add column if not exists moved_from timestamptz,
  -- Asked for the result at the end, an hour later and the next morning.
  add column if not exists told_end_at timestamptz,
  add column if not exists told_hour_at timestamptz,
  add column if not exists told_morning_at timestamptz,
  -- Who pressed Remind me later, and until when.
  add column if not exists later jsonb not null default '{}' check (jsonb_typeof(later) = 'object');

alter table public.app_sales_steps
  add column if not exists item text check (item in ('portfolio', 'brochure', 'pricing', 'details', 'other')),
  add column if not exists send_to text check (char_length(send_to) <= 254),
  add column if not exists remind_at timestamptz,
  add column if not exists told_at timestamptz,
  drop constraint if exists app_sales_steps_kind_check,
  add constraint app_sales_steps_kind_check check (
    kind in ('task', 'follow_up', 'send', 'rebook', 'check_in', 'reminder')
    and (kind in ('follow_up', 'rebook')) = (follow_number is not null)
  );

create index if not exists app_sales_steps_owner_idx
  on public.app_sales_steps (owner_id, person_id) where archived_at is null;
create index if not exists app_sales_people_campaign_idx
  on public.app_sales_people (campaign_id, owner_id) where archived_at is null;
create index if not exists app_sales_steps_remind_idx
  on public.app_sales_steps (remind_at) where remind_at is not null and told_at is null;

alter table public.app_sales_campaigns
  add column if not exists member_ids uuid[] not null default '{}';

alter table public.app_sales_settings
  add column if not exists rebook_days integer[] not null default '{0,2,5}',
  add column if not exists check_in_days integer not null default 3 check (check_in_days between 1 and 60),
  alter column remind_minutes set default 30;
update public.app_sales_settings s set remind_minutes = 30 where s.id and s.remind_minutes = 60;

-- Meetings already marked done are not asked about again.
update public.app_sales_meetings m
set result_at = coalesce(m.saved_at, m.ends_at), result_by = m.saved_by
where m.status = 'done' and m.result_at is null;

-- The Meetings tab goes to whoever already sees leads.
update public.app_profiles p
set tab_access = p.tab_access || jsonb_build_object('sales_meetings',
  case when 'write' in (p.tab_access ->> 'sales_campaigns', p.tab_access ->> 'sales_pipeline', p.tab_access ->> 'sales_calendar')
    then 'write' else 'read' end)
where p.tab_access ?| array['sales_campaigns', 'sales_pipeline', 'sales_calendar'] and not p.tab_access ? 'sales_meetings';

do $$
declare
  code text := pg_get_functiondef('private.app_profile_tabs()'::regprocedure);
  before constant text := '"sales_calendar": "write",';
begin
  if position(before in code) = 0 then
    raise exception 'The list of Sales tabs is not where it was.';
  end if;
  execute replace(code, before, '"sales_meetings": "write",' || E'\n      ' || before);
end;
$$;

-- Who sees what. A Super Admin sees every lead. Everyone else sees the leads they own, booked or take the meeting for.

create or replace function private.sales_sees(target uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_owner() or exists (
    select 1 from public.app_sales_people p
    cross join (select auth.uid() as id) me
    where p.id = target and (
      p.owner_id = me.id
      or exists (
        select 1 from public.app_sales_meetings m
        where m.person_id = p.id and (me.id in (m.host_id, m.booked_by) or me.id = any(m.also_ids))
      )
      -- Someone given a follow up on another person's lead can open that lead.
      or exists (
        select 1 from public.app_sales_steps s
        where s.person_id = p.id and s.owner_id = me.id and s.archived_at is null
      )
    )
  );
$$;

create or replace function private.sales_guard(target uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.app_sales_people p where p.id = target) and not private.sales_sees(target) then
    raise exception 'This lead is with someone else.' using errcode = 'P0001';
  end if;
end;
$$;

create or replace function private.sales_guard_meeting(target uuid)
returns void
language sql
stable
security definer
set search_path = ''
as $$
  select private.sales_guard(m.person_id) from public.app_sales_meetings m where m.id = target;
$$;

-- What a list may show. Goes into the filters, so sales_matches stays quick on thousands of leads.
create or replace function private.sales_scope(f jsonb)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select (coalesce(f, '{}'::jsonb) - 'me' - 'shared') || case when private.is_owner() then '{}'::jsonb
    else jsonb_build_object('me', (select auth.uid()), 'shared', to_jsonb(array(
      select distinct m.person_id::text from public.app_sales_meetings m
      where (select auth.uid()) in (m.host_id, m.booked_by)
    ))) end;
$$;

-- No search_path here, so Postgres can fold it into the query. It only uses built in operators.
create or replace function private.sales_in_scope(p public.app_sales_people, f jsonb)
returns boolean
language sql
immutable
as $$
  select f ->> 'me' is null or p.owner_id = (f ->> 'me')::uuid or coalesce(f -> 'shared' ? p.id::text, false);
$$;

create or replace function private.sales_flag(p public.app_sales_people)
returns text
language sql
stable
set search_path = ''
as $$
  select case when p.stage <> 'meeting_booked' then null
    when exists (select 1 from public.app_sales_meetings m where m.person_id = p.id and m.status = 'booked') then
      case when exists (
        select 1 from public.app_sales_meetings m
        where m.person_id = p.id and (m.status = 'no_show' or (m.status = 'booked' and m.moved_from is not null))
      ) then 'rescheduled' end
    when (
      select m.status from public.app_sales_meetings m
      where m.person_id = p.id and m.status <> 'cancelled' order by m.starts_at desc limit 1
    ) = 'no_show' then 'no_show' end;
$$;

create or replace function private.sales_misses(target uuid)
returns integer
language sql
stable
set search_path = ''
as $$
  select count(*)::integer from public.app_sales_meetings m where m.person_id = target and m.status = 'no_show';
$$;

create or replace function private.sales_matches(p public.app_sales_people, f jsonb)
returns boolean
language sql
stable
set search_path = ''
as $$
  select p.archived_at is null
    and (f ->> 'warm' is null or p.warm_at is not null)
    and (f ->> 'profile' is null or p.profile_id = (f ->> 'profile')::uuid)
    and (f ->> 'campaign' is null or p.campaign_id = (f ->> 'campaign')::uuid)
    and (f ->> 'owner' is null or p.owner_id = (f ->> 'owner')::uuid)
    and coalesce(private.sales_in_scope(p, f), false)
    and (f ->> 'temperature' is null or p.temperature = f ->> 'temperature')
    and (f ->> 'stage' is null or p.stage = f ->> 'stage')
    and (f ->> 'missed' is null or coalesce(private.sales_flag(p) = 'no_show', false))
    and (f ->> 'campaign' is not null or f ->> 'search' is not null or f ->> 'warm' is not null
      or private.sales_open_campaign(p))
    and (f ->> 'overdue' is null or coalesce(private.sales_overdue(p), false))
    and case when f ->> 'follow' is null then true
      else coalesce(private.sales_due_in(private.sales_next_due(p.id), f ->> 'follow'), false) end
    and (f ->> 'search' is null or
      (p.full_name || ' ' || p.company || ' ' || coalesce(p.linkedin_key, '') || ' ' || p.job_title)
        ilike '%' || replace(replace(replace(f ->> 'search', '\', '\\'), '%', '\%'), '_', '\_') || '%');
$$;

-- A Super Admin or the person who took the meeting says how it went.
create or replace function private.sales_can_fill(m public.app_sales_meetings)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_owner() or coalesce((select auth.uid()) = m.host_id, false);
$$;

create or replace function private.sales_fillers(m public.app_sales_meetings)
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select array(
    select p.id from public.app_profiles p
    where p.is_active and p.archived_at is null and (p.role = 'owner' or p.id = m.host_id)
  );
$$;

-- Emails of the picked people. Accounts nobody has signed in to yet get none.
create or replace function private.sales_inboxes(ids uuid[])
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(distinct lower(coalesce(p.email, u.email)::text)), '[]'::jsonb)
  from public.app_profiles p join auth.users u on u.id = p.id
  where p.id = any(ids) and private.in_sales(p.id) and coalesce(p.email, u.email) is not null
    and (p.activated_at is not null or u.last_sign_in_at is not null);
$$;

-- What a lead shows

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
    'flag', private.sales_flag(p),
    'misses', case when p.stage = 'meeting_booked' then private.sales_misses(p.id) else 0 end,
    'nextStepOn', s.due_on, 'nextStepKind', case when s.due_on is not null then s.kind end,
    'nextStep', case when s.id is not null then jsonb_build_object(
      'id', s.id, 'title', s.title, 'owner', private.sales_name(s.owner_id), 'dueOn', s.due_on, 'kind', s.kind
    ) end,
    'meeting', (
      select jsonb_build_object('id', m.id, 'startsAt', m.starts_at, 'endsAt', m.ends_at)
      from public.app_sales_meetings m
      where m.person_id = p.id and m.status = 'booked'
      order by m.starts_at limit 1
    )
  )
  from (select 1) one
  left join lateral (
    select x.id, x.title, x.owner_id, x.due_on, x.kind from public.app_sales_steps x
    where x.person_id = p.id and x.done_at is null and x.archived_at is null
    order by x.due_on nulls last, x.created_at limit 1
  ) s on true;
$$;

create or replace function private.sales_meeting_json(m public.app_sales_meetings)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', m.id, 'personId', m.person_id, 'title', m.title,
    'startsAt', m.starts_at, 'endsAt', m.ends_at, 'status', m.status,
    'host', private.sales_name(m.host_id), 'hostId', m.host_id,
    'bookedBy', private.sales_name(m.booked_by), 'bookedById', m.booked_by,
    'context', m.context, 'brief', m.brief, 'notes', m.notes, 'outcome', m.outcome,
    'briefRev', m.brief_rev, 'briefBy', private.sales_name(m.brief_by), 'briefAt', m.brief_at,
    'savedAt', m.saved_at, 'savedBy', private.sales_name(m.saved_by),
    'cancelReason', m.cancel_reason,
    'meetUrl', m.meet_url, 'googleLink', m.google_link,
    'googleEventId', m.google_event_id, 'linked', private.sales_linked(m),
    'syncState', m.sync_state, 'syncError', m.sync_error,
    'shareToken', m.share_token
  ) || jsonb_build_object(
    'kind', m.deal, 'discussed', m.discussed, 'needs', m.needs,
    'asked', to_jsonb(m.asked), 'askedOther', m.asked_other, 'sendTo', m.send_to, 'videoUrl', m.video_url,
    'resultAt', m.result_at, 'resultBy', private.sales_name(m.result_by),
    'canFill', private.sales_can_fill(m), 'movedFrom', m.moved_from,
    'name', p.full_name, 'company', p.company, 'temperature', p.temperature,
    'timezone', p.timezone, 'email', p.email, 'stage', p.stage,
    'flag', private.sales_flag(p), 'misses', private.sales_misses(p.id),
    'alsoTold', coalesce((
      select jsonb_agg(private.sales_name(a) order by private.sales_name(a)) from unnest(m.also_ids) a
    ), '[]'::jsonb)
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
    'doneAt', s.done_at, 'name', p.full_name, 'company', p.company,
    'kind', s.kind, 'number', s.follow_number, 'parentId', s.for_step,
    'parent', (select t.title from public.app_sales_steps t where t.id = s.for_step),
    'item', s.item, 'sendTo', coalesce(s.send_to, case when s.kind = 'send' then p.email end),
    'remindAt', s.remind_at
  )
  from public.app_sales_people p where p.id = s.person_id;
$$;

-- The plain words of a rich text box.
create or replace function private.sales_doc_text(doc jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
  select btrim(coalesce(string_agg(t #>> '{}', ' ' order by place), ''))
  from jsonb_path_query(doc, 'strict $.**.text') with ordinality x(t, place)
  where jsonb_typeof(t) = 'string';
$$;

-- What a meeting still needs: its result, a next step, or a step that is due.
create or replace function private.sales_needs(m public.app_sales_meetings, p public.app_sales_people)
returns text
language sql
stable
set search_path = ''
as $$
  select case
    when m.status = 'booked' then case when m.ends_at <= now() then 'result' end
    when m.status = 'done' and m.result_at is null then 'result'
    when m.status not in ('done', 'no_show') or private.sales_follow_ends(p.stage) or exists (
      select 1 from public.app_sales_meetings x
      where x.person_id = m.person_id and x.id <> m.id and x.status <> 'cancelled' and x.starts_at > m.starts_at
    ) then null
    when private.sales_next_due(p.id) is null then 'next_step'
    when private.sales_next_due(p.id) <= private.sales_today() then 'due'
  end;
$$;

create or replace function private.sales_contact_line(p public.app_sales_people)
returns text
language sql
stable
set search_path = ''
as $$
  select coalesce(private.sales_name(p.owner_id), 'Someone') || case
    when p.last_message_on is not null then ' messaged them on ' || to_char(p.last_message_on, 'FMDD Mon')
    when p.request_sent_on is not null then ' sent them a request on ' || to_char(p.request_sent_on, 'FMDD Mon')
    else ' already has this lead' end || '.';
$$;

-- Steps

create or replace function private.sales_plan_follow_up(s public.app_sales_steps)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  top uuid := case when s.kind = 'follow_up' then s.for_step else s.id end;
  x public.app_sales_settings;
  n integer;
  today date := private.sales_today();
  due date;
  made public.app_sales_steps;
begin
  if top is null or s.side <> 'ours' or s.kind not in ('task', 'follow_up', 'send') or not exists (
    select 1 from public.app_sales_people p
    where p.id = s.person_id and p.archived_at is null and not private.sales_follow_ends(p.stage)
  ) or exists (
    select 1 from public.app_sales_steps y
    where y.for_step = top and y.kind = 'follow_up' and y.done_at is null and y.archived_at is null
  ) then
    return null;
  end if;
  select * into x from public.app_sales_settings y where y.id;
  if s.kind = 'send' then
    -- One check in after the last thing is sent.
    if exists (
      select 1 from public.app_sales_steps y
      where y.person_id = s.person_id and y.kind in ('send', 'check_in') and y.done_at is null and y.archived_at is null
    ) then
      return null;
    end if;
    insert into public.app_sales_steps (person_id, meeting_id, title, side, owner_id, due_on, created_by, kind, for_step)
    values (s.person_id, s.meeting_id, 'Check in', 'ours', coalesce(s.owner_id, (select auth.uid())),
      today + x.check_in_days, (select auth.uid()), 'check_in', s.id)
    returning * into made;
  else
    -- Goes on from the last one, so ticking again never repeats a follow up.
    select coalesce(max(y.follow_number), 0) + 1 into n
    from public.app_sales_steps y
    where y.for_step = top and y.kind = 'follow_up' and y.archived_at is null;
    if n > cardinality(x.follow_days) then
      return null;
    end if;
    -- A late follow up pushes the next one back, so two never land close together.
    due := case
      when n = 1 then today + x.follow_days[1]
      when s.kind = 'follow_up' then greatest(coalesce(s.due_on, today), today) + x.follow_days[n] - x.follow_days[n - 1]
      else today + x.follow_days[n] - x.follow_days[n - 1]
    end;
    insert into public.app_sales_steps
      (person_id, meeting_id, title, side, owner_id, due_on, created_by, kind, follow_number, for_step)
    values (s.person_id, s.meeting_id, 'Follow up ' || n, 'ours', coalesce(s.owner_id, (select auth.uid())), due,
      (select auth.uid()), 'follow_up', n, top)
    returning * into made;
  end if;
  perform private.sales_log(made.person_id, 'step',
    made.title || ' planned for ' || to_char(made.due_on, 'DD Mon'), null, made.meeting_id);
  return private.sales_step_json(made);
end;
$$;

-- Follow ups stop once the lead is won, parked or lost. Lost and dormant leads keep no open work at all.
create or replace function private.sales_stop_follow_ups()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.app_sales_steps s set archived_at = now()
  where s.person_id = new.id and s.done_at is null and s.archived_at is null and (
    new.stage in ('lost', 'dormant')
    or (private.sales_follow_ends(new.stage) and s.kind in ('follow_up', 'rebook', 'check_in'))
    or (old.stage = 'meeting_booked' and s.kind = 'rebook')
  );
  return null;
end;
$$;

drop trigger if exists app_sales_people_follow_ups on public.app_sales_people;
create trigger app_sales_people_follow_ups
  after update of stage on public.app_sales_people
  for each row
  when (old.stage is distinct from new.stage and (private.sales_follow_ends(new.stage) or old.stage = 'meeting_booked'))
  execute function private.sales_stop_follow_ups();

create or replace function private.sales_rebook_over(target uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.app_sales_steps s set archived_at = now()
  where s.person_id = target and s.kind = 'rebook' and s.done_at is null and s.archived_at is null;
$$;

-- Asking for a new time after a no show: the same day, then day 2 and day 5.
create or replace function private.sales_rebook(m public.app_sales_meetings)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  who uuid;
begin
  select case when private.in_sales(m.booked_by) then m.booked_by
    when private.in_sales(p.owner_id) then p.owner_id
    else coalesce((select auth.uid()), m.host_id) end
  into who from public.app_sales_people p where p.id = m.person_id;
  perform private.sales_rebook_over(m.person_id);
  insert into public.app_sales_steps (person_id, meeting_id, title, side, owner_id, due_on, created_by, kind, follow_number)
  select m.person_id, m.id,
    case when d.n = 1 then 'Ask for a new time' when d.n = cardinality(s.rebook_days) then 'Last try for a new time'
      else 'Ask again for a new time' end,
    'ours', who, private.sales_today() + d.day, (select auth.uid()), 'rebook', d.n
  from public.app_sales_settings s
  cross join lateral unnest(s.rebook_days) with ordinality d(day, n)
  where s.id;
end;
$$;

create or replace function private.sales_has_meeting(target uuid, held boolean default false)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.sales_star(target, true, true);
  perform private.sales_rebook_over(target);
  update public.app_sales_people p
  set stage = case when held then 'meeting_done' else 'meeting_booked' end
  where p.id = target and private.sales_rank(p.stage) <= 6;
end;
$$;

-- A linked event that was a no show takes its follow ups along when it is unlinked.
do $$
declare
  code text;
  item record;
begin
  for item in select * from (values
    ('private.sales_unlink(public.app_sales_meetings)', 'p.stage in (''meeting_booked'', ''reschedule'')', 'p.stage = ''meeting_booked'''),
    ('private.sales_unlink(public.app_sales_meetings)', '  delete from public.app_sales_meetings where id = m.id;',
      '  if m.status = ''no_show'' then perform private.sales_rebook_over(m.person_id); end if;' || E'\n' ||
      '  delete from public.app_sales_meetings where id = m.id;'),
    ('public.app_sales_change_lead(uuid, uuid)', 'x.stage in (''meeting_booked'', ''reschedule'')', 'x.stage = ''meeting_booked'''),
    ('public.app_sales_book(uuid, jsonb, timestamptz, timestamptz, jsonb, uuid[], text)', 'when p.stage = ''reschedule'' then ''Meeting rescheduled to ''',
      'when again then ''Meeting rescheduled to '''),
    ('public.app_sales_book(uuid, jsonb, timestamptz, timestamptz, jsonb, uuid[], text)', 'when p.stage = ''reschedule'' then ''Meeting with ''',
      'when again then ''Meeting with '''),
    ('public.app_sales_book(uuid, jsonb, timestamptz, timestamptz, jsonb, uuid[], text)', E'  name text;\nbegin', E'  name text;\n  again boolean;\nbegin'),
    ('public.app_sales_book(uuid, jsonb, timestamptz, timestamptz, jsonb, uuid[], text)', E'  if private.sales_upcoming(p.id) then',
      E'  again := coalesce(private.sales_flag(p) = ''no_show'', false);\n  if private.sales_upcoming(p.id) then'),
    ('public.app_sales_leads(jsonb, text, integer, integer)', 'p.stage <> ''reschedule''', 'coalesce(private.sales_flag(p), '''') <> ''no_show''')
  ) v(fn, before, after)
  loop
    code := pg_get_functiondef(item.fn::regprocedure);
    if position(item.before in code) = 0 then
      raise exception 'Not found in %: %', item.fn, item.before;
    end if;
    execute replace(code, item.before, item.after);
  end loop;
end;
$$;

-- Dropping, finishing and moving a meeting

create or replace function private.sales_drop(target uuid, new_status text, title text, reason text)
returns public.app_sales_meetings
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.app_sales_meetings := private.sales_booked_meeting(target);
  name text;
  lead_owner uuid;
  back text;
  times integer;
begin
  update public.app_sales_meetings x set status = new_status, cancel_reason = nullif(btrim(reason), ''), later = '{}'
  where x.id = target returning * into m;
  if new_status = 'cancelled' and not private.sales_upcoming(m.person_id)
     and coalesce(m.stage_before, 'replied') <> 'meeting_booked' then
    update public.app_sales_people p set stage = coalesce(m.stage_before, 'replied')
    where p.id = m.person_id and p.stage = 'meeting_booked'
    returning p.stage into back;
  end if;
  select coalesce(nullif(p.full_name, ''), 'A lead'), p.owner_id into name, lead_owner
  from public.app_sales_people p where p.id = m.person_id;
  perform private.sales_log(m.person_id, 'meeting', title, reason, m.id);
  if back is not null then
    perform private.sales_log(m.person_id, 'stage', 'Back to ' || private.sales_stage_label(back) || ', meeting cancelled', null, m.id);
  end if;
  if new_status = 'no_show' then
    if not private.sales_upcoming(m.person_id) then
      perform private.sales_star(m.person_id, true, true);
      update public.app_sales_people p set stage = 'meeting_booked'
      where p.id = m.person_id and private.sales_rank(p.stage) between 1 and 5;
      perform private.sales_rebook(m);
    end if;
    times := private.sales_misses(m.person_id);
    perform private.sales_tell(array[m.booked_by, lead_owner], 'sales_meeting',
      name || ' did not show up' || case when times > 1 then ', ' || times || ' times now' else '' end,
      'The meeting was ' || private.sales_day(m.starts_at) || '. Ask for a new time today.', '/sales/people/' || m.person_id);
  else
    perform private.sales_tell(private.sales_meeting_people(m), 'sales_meeting',
      'Meeting with ' || name || ' cancelled', private.sales_day(m.starts_at), '/sales/people/' || m.person_id);
  end if;
  return m;
end;
$$;

drop function if exists private.sales_finish(uuid);
create or replace function private.sales_finish(target uuid, tell boolean default true)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.app_sales_meetings;
  name text;
begin
  update public.app_sales_meetings x
  set status = 'done', saved_at = now(), saved_by = (select auth.uid()), later = '{}'
  where x.id = target and x.status in ('booked', 'no_show') and x.starts_at <= now()
  returning * into m;
  if m.id is null then
    return false;
  end if;
  perform private.sales_rebook_over(m.person_id);
  update public.app_sales_people p set stage = 'meeting_done'
  where p.id = m.person_id and private.sales_rank(p.stage) between 1 and 6;
  perform private.sales_log(m.person_id, 'meeting', left('Meeting done, marked by ' || coalesce(private.actor_name(), 'the team'), 300), null, m.id);
  if tell then
    select coalesce(nullif(p.full_name, ''), 'a lead') into name from public.app_sales_people p where p.id = m.person_id;
    perform private.sales_tell(private.sales_meeting_people(m), 'sales_meeting', 'Meeting with ' || name || ' done',
      'Marked by ' || coalesce(private.actor_name(), 'the team'), '/sales/meetings/' || m.id);
  end if;
  return true;
end;
$$;

create or replace function private.sales_reschedule(target uuid, slot_start timestamptz, slot_end timestamptz, reason text, by_google boolean)
returns public.app_sales_meetings
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.app_sales_meetings := private.sales_booked_meeting(target);
  was timestamptz := m.starts_at;
  name text;
begin
  update public.app_sales_meetings x
  set starts_at = slot_start, ends_at = slot_end, scheduled_at = now(), reminded_at = null, notes_reminded_at = null,
    moved_from = x.starts_at, told_end_at = null, told_hour_at = null, told_morning_at = null, later = '{}'
  where x.id = target returning * into m;
  select coalesce(nullif(p.full_name, ''), 'a lead') into name from public.app_sales_people p where p.id = m.person_id;
  perform private.sales_log(m.person_id, 'meeting',
    'Meeting moved to ' || private.sales_day(slot_start) || ' from ' || private.sales_day(was)
      || case when by_google then ' in Google Calendar' else '' end, reason, m.id);
  perform private.sales_tell(private.sales_meeting_people(m), 'sales_meeting', 'Meeting with ' || name || ' moved',
    'Now ' || private.sales_day(slot_start), '/sales/meetings/' || m.id);
  return m;
end;
$$;

-- The next step of a lead: a task with a person and a date, a day to come back, or lost.
create or replace function private.sales_set_next(target uuid, meeting uuid, next jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  mode text := coalesce(next ->> 'mode', 'step');
  what text := left(btrim(coalesce(next ->> 'title', '')), 300);
  who uuid := nullif(next ->> 'ownerId', '')::uuid;
  due date := nullif(next ->> 'dueOn', '')::date;
  planned uuid := nullif(next ->> 'id', '')::uuid;
  name text;
  told boolean;
begin
  if mode = 'lost' then
    perform private.sales_move(target, 'lost', jsonb_build_object('reason', next ->> 'reason'));
    return;
  elsif mode = 'nurture' then
    if due is null then raise exception 'Pick the date to come back.' using errcode = 'P0001'; end if;
    perform private.sales_move(target, 'nurture', jsonb_build_object('date', due));
    return;
  end if;
  if what = '' then raise exception 'Write the next step.' using errcode = 'P0001'; end if;
  if due is null then raise exception 'Pick a date for the next step.' using errcode = 'P0001'; end if;
  if due < private.sales_today() then raise exception 'Pick today or a later date.' using errcode = 'P0001'; end if;
  if who is null or not private.in_sales(who) then
    raise exception 'Pick who does the next step.' using errcode = 'P0001';
  end if;
  if planned is not null then
    select s.owner_id is distinct from who into told from public.app_sales_steps s
    where s.id = planned and s.person_id = target and s.done_at is null and s.archived_at is null;
    update public.app_sales_steps s set title = what, owner_id = who, due_on = due
    where s.id = planned and s.person_id = target and s.done_at is null and s.archived_at is null;
    if not found then planned := null; end if;
  end if;
  if planned is null then
    insert into public.app_sales_steps (person_id, meeting_id, title, side, owner_id, due_on, created_by)
    values (target, meeting, what, 'ours', who, due, me);
    perform private.sales_log(target, 'step', left('Next step: ' || what || ', ' || private.sales_name(who) || ', ' || to_char(due, 'FMDD Mon'), 300), null, meeting);
    told := true;
  end if;
  if told and who is distinct from me then
    select coalesce(nullif(p.full_name, ''), 'A lead') into name from public.app_sales_people p where p.id = target;
    perform private.sales_tell(array[who], 'sales_step', name || ': ' || what,
      'Due ' || to_char(due, 'FMDD Mon') || ', from ' || coalesce(private.actor_name(), 'the team'), '/sales/people/' || target);
  end if;
end;
$$;

-- How did it go?
create or replace function public.app_sales_save_result(target uuid, payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  m public.app_sales_meetings;
  p public.app_sales_people;
  today date := private.sales_today();
  next jsonb := case when jsonb_typeof(payload -> 'next') = 'object' then payload -> 'next' end;
  mode text := coalesce(next ->> 'mode', 'step');
  items text[] := array(
    select x from unnest(array['portfolio', 'brochure', 'pricing', 'details', 'other']) x
    where coalesce(payload -> 'asked', '[]'::jsonb) ? x
  );
  other text := left(btrim(coalesce(payload ->> 'askedOther', '')), 120);
  doc jsonb := payload -> 'discussed';
  plain text;
  who uuid := nullif(next ->> 'ownerId', '')::uuid;
  due date := nullif(next ->> 'dueOn', '')::date;
  mail_to text := lower(nullif(btrim(payload ->> 'sendTo'), ''));
  made text[];
  name text;
  first_time boolean;
begin
  perform private.require_sales('write');
  select * into m from public.app_sales_meetings x where x.id = target for update;
  if m.id is null or m.status = 'cancelled' then
    raise exception 'This meeting was cancelled.' using errcode = 'P0001';
  end if;
  if not private.sales_can_fill(m) then
    raise exception 'Only who took the meeting or a Super Admin can add the result.' using errcode = 'P0001';
  end if;
  if m.starts_at > now() then
    raise exception 'The meeting has not started yet.' using errcode = 'P0001';
  end if;
  if jsonb_typeof(doc) is distinct from 'object' then
    raise exception 'Those notes could not be saved.' using errcode = 'P0001';
  end if;
  plain := left(private.sales_doc_text(doc), 20000);
  if plain = '' then raise exception 'Write what was discussed.' using errcode = 'P0001'; end if;
  if coalesce(payload ->> 'kind', '') not in ('client', 'partnership') then
    raise exception 'Pick client or partnership.' using errcode = 'P0001';
  end if;
  if coalesce(payload ->> 'temperature', '') not in ('cold', 'warm', 'hot') then
    raise exception 'Pick cold, warm or hot.' using errcode = 'P0001';
  end if;
  if 'other' = any(items) and other = '' then
    raise exception 'Write what else they asked for.' using errcode = 'P0001';
  end if;
  first_time := m.result_at is null;

  if m.status <> 'done' then
    perform private.sales_finish(target, false);
  end if;
  update public.app_sales_meetings x
  set deal = payload ->> 'kind', discussed = doc, notes = plain,
    needs = left(btrim(coalesce(payload ->> 'needs', '')), 2000),
    asked = items, asked_other = case when 'other' = any(items) then other else '' end,
    send_to = mail_to, video_url = nullif(btrim(payload ->> 'videoUrl'), ''),
    outcome = payload ->> 'temperature', result_at = coalesce(x.result_at, now()), result_by = me, later = '{}'
  where x.id = target;
  update public.app_sales_people x
  set temperature = payload ->> 'temperature', email = coalesce(x.email, mail_to)
  where x.id = m.person_id returning * into p;
  name := coalesce(nullif(p.full_name, ''), 'A lead');

  -- Each thing they asked for is its own task. Saving again never makes the same one twice.
  update public.app_sales_steps s set archived_at = now()
  where s.meeting_id = target and s.kind = 'send' and s.done_at is null and s.archived_at is null
    and not s.item = any(items);
  update public.app_sales_steps s set send_to = mail_to
  where s.meeting_id = target and s.kind = 'send' and s.done_at is null and s.archived_at is null;
  if cardinality(items) > 0 and mode <> 'lost' then
    if mode <> 'step' or next is null then
      who := me;
      due := today;
    end if;
    if due is null or due < today then raise exception 'Pick a date for the next step.' using errcode = 'P0001'; end if;
    if who is null or not private.in_sales(who) then
      raise exception 'Pick who does the next step.' using errcode = 'P0001';
    end if;
    with added as (
      insert into public.app_sales_steps (person_id, meeting_id, title, side, owner_id, due_on, created_by, kind, item, send_to)
      select m.person_id, target, 'Send ' || case when i = 'other' then other else i end, 'ours', who, due, me, 'send', i, mail_to
      from unnest(items) i
      where not exists (
        select 1 from public.app_sales_steps s
        where s.meeting_id = target and s.kind = 'send' and s.item = i and s.archived_at is null
      )
      returning case when item = 'other' then other else item end as thing
    )
    select array_agg(added.thing) into made from added;
    if made is not null then
      perform private.sales_log(m.person_id, 'step',
        left('To send: ' || array_to_string(made, ', ') || ', ' || private.sales_name(who) || ', ' || to_char(due, 'FMDD Mon'), 300), null, target);
      if who is distinct from me then
        perform private.sales_tell(array[who], 'sales_step',
          name || ' needs the ' || regexp_replace(array_to_string(made, ', '), ', ([^,]*)$', ' and \1'),
          'Send ' || case when cardinality(made) > 1 then 'them' else 'it' end || ' to '
            || coalesce(mail_to, p.email, 'them') || ' by ' || to_char(due, 'FMDD Mon'),
          '/sales/people/' || m.person_id);
      end if;
    end if;
  end if;

  if next is not null and (mode <> 'step' or btrim(coalesce(next ->> 'title', '')) <> '' or cardinality(items) = 0) then
    perform private.sales_set_next(m.person_id, target, next);
  elsif not private.sales_follow_ends(p.stage) and private.sales_next_due(m.person_id) is null
    and not private.sales_upcoming(m.person_id) then
    raise exception 'Add the next step.' using errcode = 'P0001';
  end if;

  perform private.sales_log(m.person_id, 'meeting',
    left(case when first_time then 'Meeting result added by ' else 'Meeting result changed by ' end || coalesce(private.actor_name(), 'the team'), 300),
    plain, target);
  if first_time then
    perform private.sales_tell(array[m.booked_by, p.owner_id], 'sales_meeting', 'Meeting with ' || name || ' done',
      left(plain, 200), '/sales/meetings/' || target);
  end if;
  return jsonb_build_object('personId', m.person_id, 'items', coalesce(to_jsonb(made), '[]'::jsonb));
end;
$$;

create or replace function public.app_sales_result_later(target uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_sales('write');
  update public.app_sales_meetings m
  set later = m.later || jsonb_build_object((select auth.uid())::text, now() + interval '1 hour')
  where m.id = target and m.status = 'booked' and m.ends_at <= now() and private.sales_can_fill(m);
end;
$$;

-- Used by What's next, and by a meeting that was cancelled after it should have happened.
create or replace function public.app_sales_set_next(target uuid, next jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_sales('write');
  perform private.sales_guard(target);
  perform private.sales_set_next(target, null, next);
end;
$$;

-- Remind me

create or replace function public.app_sales_remind(target uuid, who uuid, on_date date, at_time text default null, note text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  s public.app_sales_settings;
  what text := left(coalesce(nullif(btrim(note), ''), 'Follow up'), 300);
  name text;
  at timestamptz;
  made uuid;
begin
  perform private.require_sales('write');
  perform private.sales_guard(target);
  select * into s from public.app_sales_settings x where x.id;
  who := coalesce(who, me);
  if not private.in_sales(who) then raise exception 'Pick someone from the sales team.' using errcode = 'P0001'; end if;
  if on_date is null or on_date < private.sales_today() then
    raise exception 'Pick today or a later date.' using errcode = 'P0001';
  end if;
  at := (on_date + coalesce(nullif(at_time, ''), s.digest_time)::time) at time zone s.timezone;
  if nullif(at_time, '') is not null and at <= now() then
    raise exception 'That time has passed. Pick a later one.' using errcode = 'P0001';
  end if;
  select coalesce(nullif(p.full_name, ''), 'A lead') into name from public.app_sales_people p
  where p.id = target and p.archived_at is null;
  if name is null then raise exception 'This person is no longer here.' using errcode = 'P0001'; end if;
  insert into public.app_sales_steps (person_id, title, side, owner_id, due_on, created_by, kind, remind_at, told_at)
  values (target, what, 'ours', who, on_date, me, 'reminder', at, case when at <= now() then now() end)
  returning id into made;
  perform private.sales_log(target, 'step',
    left('Reminder for ' || private.sales_name(who) || ' on ' || to_char(on_date, 'FMDD Mon') || ': ' || what, 300));
  if who is distinct from me then
    perform private.sales_tell(array[who], 'sales_step', name || ': ' || what,
      'Reminder on ' || to_char(on_date, 'FMDD Mon') || ', from ' || coalesce(private.actor_name(), 'the team'), '/sales/people/' || target);
  end if;
  return made;
end;
$$;

create or replace function public.app_sales_move_step(target uuid, on_date date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.app_sales_steps;
  zone text;
begin
  perform private.require_sales('write');
  select * into s from public.app_sales_steps x where x.id = target and x.done_at is null and x.archived_at is null for update;
  if s.id is null then raise exception 'This action item is no longer here.' using errcode = 'P0001'; end if;
  perform private.sales_guard(s.person_id);
  if on_date is null or on_date < private.sales_today() then
    raise exception 'Pick today or a later date.' using errcode = 'P0001';
  end if;
  select x.timezone into zone from public.app_sales_settings x where x.id;
  update public.app_sales_steps x
  set due_on = on_date, told_at = null,
    remind_at = case when x.remind_at is not null then (on_date + (x.remind_at at time zone zone)::time) at time zone zone end
  where x.id = target;
  if s.due_on is distinct from on_date then
    perform private.sales_log(s.person_id, 'step', left('Moved to ' || to_char(on_date, 'FMDD Mon') || ': ' || s.title, 300), null, s.meeting_id);
  end if;
end;
$$;

create or replace function public.app_sales_tick_step(target uuid, done boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.app_sales_steps;
  p public.app_sales_people;
  next jsonb;
begin
  perform private.require_sales('write');
  select * into s from public.app_sales_steps x where x.id = target and x.archived_at is null;
  if s.id is null then
    raise exception 'This action item is no longer here.' using errcode = 'P0001';
  end if;
  perform private.sales_guard(s.person_id);
  select * into p from public.app_sales_people x where x.id = s.person_id for update;
  -- Opening a step again takes back the follow up that was waiting after it.
  if not done then
    update public.app_sales_steps x set archived_at = now()
    where x.for_step = coalesce(s.for_step, s.id) and x.kind in ('follow_up', 'check_in') and x.id <> target
      and x.done_at is null and x.archived_at is null
      and exists (select 1 from public.app_sales_steps y where y.id = target and y.done_at is not null);
  end if;
  update public.app_sales_steps x
  set done_at = case when done then now() end, done_by = case when done then (select auth.uid()) end
  where x.id = target and x.archived_at is null and (x.done_at is null) = done
  returning * into s;
  if s.id is null then
    return jsonb_build_object('next', null, 'last', false, 'ask', false);
  end if;
  perform private.sales_log(s.person_id, 'step',
    left(case when done then 'Done: ' else 'Opened again: ' end || s.title, 300), null, s.meeting_id);
  if done then
    next := private.sales_plan_follow_up(s);
  end if;
  return jsonb_build_object('next', next, 'last', done and s.kind = 'follow_up' and next is null,
    -- What's next? is asked after a follow up, and whenever the lead would sit with nothing planned.
    'ask', done and s.kind <> 'rebook' and not private.sales_follow_ends(p.stage) and not private.sales_upcoming(p.id)
      and (s.kind in ('follow_up', 'check_in', 'reminder') or not exists (
        select 1 from public.app_sales_steps x where x.person_id = p.id and x.done_at is null and x.archived_at is null
      )));
end;
$$;

-- Lists

drop function if exists public.app_sales_campaign_list();
create or replace function public.app_sales_campaign_list(who uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  every boolean := private.is_owner();
  f jsonb;
begin
  perform private.require_sales('sales_campaigns');
  if not every then who := null; end if;
  f := private.sales_scope('{}');
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', c.id, 'name', c.name, 'profileName', c.profile_name,
      'leads', coalesce(n.leads, 0),
      'contacted', coalesce(n.contacted, 0),
      'replied', coalesce(n.replied, 0),
      'missed', coalesce(n.missed, 0),
      'profiles', coalesce(g.profiles, '[]'::jsonb),
      'members', case when every then to_jsonb(c.member_ids) else '[]'::jsonb end,
      'archived', c.archived_at is not null
    ) order by c.archived_at is not null, c.created_at desc)
    from public.app_sales_campaigns c
    left join lateral (
      select
        count(*) as leads,
        count(*) filter (where p.stage <> 'sourced') as contacted,
        count(*) filter (where private.sales_flag(p) = 'no_show') as missed,
        count(*) filter (where p.stage in ('replied', 'meeting_booked', 'meeting_done', 'proposal_sent', 'won')) as replied
      from public.app_sales_people p
      where p.campaign_id = c.id and p.archived_at is null
        and (who is null or p.owner_id = who) and private.sales_in_scope(p, f)
    ) n on true
    left join lateral (
      select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'color', x.color, 'leads', x.leads)
        order by x.leads desc, x.name) as profiles
      from (
        select x.id, x.name, x.color, count(*) as leads
        from public.app_sales_people p
        join public.app_sales_profiles x on x.id = p.profile_id
        where p.campaign_id = c.id and p.archived_at is null
          and (who is null or p.owner_id = who) and private.sales_in_scope(p, f)
        group by x.id, x.name, x.color
      ) x
    ) g on true
    where (every and who is null) or n.leads > 0 or coalesce(who, (select auth.uid())) = any(c.member_ids)
  ), '[]'::jsonb);
end;
$$;

create or replace function public.app_sales_set_members(target uuid, members uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_sales('setup');
  if not private.is_owner() then
    raise exception 'Only a Super Admin can add people to a campaign.' using errcode = '42501';
  end if;
  update public.app_sales_campaigns c
  set member_ids = array(select distinct x from unnest(members) x where private.in_sales(x))
  where c.id = target;
end;
$$;

create or replace function public.app_sales_meeting_list(
  tab text default 'action', filters jsonb default '{}'::jsonb, skip integer default 0, take integer default 50
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  f jsonb;
begin
  perform private.require_sales('sales_meetings');
  f := private.sales_scope(jsonb_strip_nulls(filters));
  return (
    with found as materialized (
      select m.id, m.starts_at, m.status, private.sales_needs(m, p) as needs,
        m.status = 'booked' and m.ends_at > now() as ahead,
        m.status = 'no_show' and private.sales_flag(p) = 'no_show' and not exists (
          select 1 from public.app_sales_meetings x
          where x.person_id = m.person_id and x.status = 'no_show' and x.starts_at > m.starts_at
        ) as missed
      from public.app_sales_meetings m
      join public.app_sales_people p on p.id = m.person_id and p.archived_at is null
      where private.sales_in_scope(p, f)
        and (f ->> 'campaign' is null or p.campaign_id = (f ->> 'campaign')::uuid)
        and (f ->> 'owner' is null or p.owner_id = (f ->> 'owner')::uuid)
        and (f ->> 'host' is null or m.host_id = (f ->> 'host')::uuid)
        and (f ->> 'kind' is null or m.deal = f ->> 'kind')
        and (f ->> 'search' is null or (p.full_name || ' ' || p.company || ' ' || m.title)
          ilike '%' || replace(replace(replace(f ->> 'search', '\', '\\'), '%', '\%'), '_', '\_') || '%')
    ), kept as (
      select * from found x
      where (f ->> 'result' is null or case f ->> 'result'
          when 'waiting' then x.needs = 'result'
          when 'done' then x.status = 'done' and x.needs is distinct from 'result'
          else x.status = f ->> 'result' end)
        and (f ->> 'noNext' is null or x.needs = 'next_step')
    ), here as (
      select k.*, row_number() over (order by
        case when tab = 'upcoming' then k.starts_at end, k.starts_at desc, k.id
      ) as place
      from kept k
      where case tab when 'action' then k.needs is not null when 'upcoming' then k.ahead
        when 'no_show' then coalesce(k.missed, false) else true end
    )
    select jsonb_build_object(
      'counts', (select jsonb_build_object(
        'action', count(*) filter (where k.needs is not null), 'upcoming', count(*) filter (where k.ahead),
        'no_show', count(*) filter (where k.missed), 'all', count(*)
      ) from kept k),
      'total', (select count(*) from here),
      'rows', coalesce((
        select jsonb_agg(
          (private.sales_meeting_json(m) - 'brief' - 'context' - 'discussed') || jsonb_build_object(
            'notes', left(m.notes, 300), 'needsNow', h.needs,
            'campaign', (select c.name from public.app_sales_campaigns c where c.id = p.campaign_id),
            'next', case when m.status <> 'cancelled' and not private.sales_follow_ends(p.stage) then (
              select private.sales_step_json(s) from public.app_sales_steps s
              where s.person_id = p.id and s.done_at is null and s.archived_at is null
              order by s.due_on nulls last, s.created_at limit 1
            ) end
          ) order by h.place)
        from here h
        join public.app_sales_meetings m on m.id = h.id
        join public.app_sales_people p on p.id = m.person_id
        where h.place > greatest(skip, 0) and h.place <= greatest(skip, 0) + least(greatest(take, 1), 200)
      ), '[]'::jsonb)
    )
  );
end;
$$;

drop function if exists public.app_sales_calendar(timestamptz, timestamptz);
create or replace function public.app_sales_calendar(from_at timestamptz, to_at timestamptz, who uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  perform private.require_sales('sales_calendar');
  if not private.is_owner() then who := null; end if;
  return (
    with near as materialized (
      select m.*, case when who is not null then who = any(private.sales_meeting_people(m))
        else private.sales_sees(m.person_id) end as shown
      from public.app_sales_meetings m
      join public.app_sales_people p on p.id = m.person_id and p.archived_at is null
      where m.status <> 'cancelled' and m.starts_at < to_at and m.ends_at > from_at
    )
    select jsonb_build_object(
      'meetings', coalesce((
        select jsonb_agg(private.sales_meeting_json(m) order by m.starts_at)
        from public.app_sales_meetings m join near n on n.id = m.id and n.shown
      ), '[]'::jsonb),
      -- Someone else's meeting only blocks the time.
      'hidden', coalesce((
        select jsonb_agg(jsonb_build_object('eventId', n.google_event_id, 'startsAt', n.starts_at, 'endsAt', n.ends_at) order by n.starts_at)
        from near n where not coalesce(n.shown, false)
      ), '[]'::jsonb),
      'steps', coalesce((
        select jsonb_agg(private.sales_step_json(s) order by s.due_on, s.created_at)
        from public.app_sales_steps s
        join public.app_sales_people p on p.id = s.person_id and p.archived_at is null
        cross join (select x.timezone from public.app_sales_settings x where x.id) z
        where s.done_at is null and s.archived_at is null
          and s.due_on >= (from_at at time zone z.timezone)::date
          and s.due_on <= (to_at at time zone z.timezone)::date
          and case when private.is_owner() then who is null or s.owner_id = who or (s.owner_id is null and p.owner_id = who)
            else s.owner_id = me or p.owner_id = me end
      ), '[]'::jsonb),
      'busy', coalesce((
        select jsonb_agg(jsonb_build_object('startsAt', b.starts_at, 'endsAt', b.ends_at) order by b.starts_at)
        from (
          select m.starts_at, m.ends_at from public.app_meetings m
          where m.status = 'booked' and m.starts_at < to_at and m.ends_at > from_at
          union all
          select k.starts_at, k.ends_at from public.app_booking_blocks k
          where k.starts_at < to_at and k.ends_at > from_at
          union all
          select n.starts_at, n.ends_at from near n where not coalesce(n.shown, false) and n.status = 'booked'
        ) b
      ), '[]'::jsonb)
    )
  );
end;
$$;

drop function if exists public.app_sales_today(boolean);
create or replace function public.app_sales_today(who uuid default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  every boolean := private.is_owner();
  zone text;
  today date;
begin
  perform private.require_sales('sales_today');
  perform private.sales_wake();
  if not every then who := me; end if;
  select s.timezone into zone from public.app_sales_settings s where s.id;
  today := private.sales_today();
  return jsonb_build_object(
    'meetings', coalesce((
      select jsonb_agg(private.sales_meeting_json(m) order by m.starts_at)
      from public.app_sales_meetings m
      join public.app_sales_people p on p.id = m.person_id and p.archived_at is null
      where m.status = 'booked' and m.ends_at > now()
        and (m.starts_at at time zone zone)::date between today and today + 7
        and (who is null or who = any(private.sales_meeting_people(m)))
    ), '[]'::jsonb),
    'results', coalesce((
      select jsonb_agg(private.sales_meeting_json(m) order by m.starts_at)
      from public.app_sales_meetings m
      join public.app_sales_people p on p.id = m.person_id and p.archived_at is null
      where m.ends_at <= now() and (m.status = 'booked' or (m.status = 'done' and m.result_at is null))
        and (who is null or who = any(private.sales_meeting_people(m)))
    ), '[]'::jsonb),
    'steps', coalesce((
      select jsonb_agg(private.sales_step_json(s) order by s.due_on nulls last, s.remind_at nulls first, s.created_at)
      from public.app_sales_steps s
      join public.app_sales_people p on p.id = s.person_id and p.archived_at is null
      where s.done_at is null and s.archived_at is null and (s.due_on is null or s.due_on <= today + 7)
        and p.stage <> 'dormant'
        and (who is null or s.owner_id = who or ((s.side = 'theirs' or s.kind = 'follow_up') and p.owner_id = who))
    ), '[]'::jsonb),
    'messages', coalesce((
      select jsonb_agg(private.sales_card(p) order by p.next_message_on, p.full_name)
      from (
        select * from public.app_sales_people p
        where p.archived_at is null and p.next_message_on <= today
          and (who is null or p.owner_id = who) and private.sales_open_campaign(p)
        order by p.next_message_on, p.full_name limit 100
      ) p
    ), '[]'::jsonb),
    'messagesTotal', (
      select count(*) from public.app_sales_people p
      where p.archived_at is null and p.next_message_on <= today
        and (who is null or p.owner_id = who) and private.sales_open_campaign(p)
    )
  );
end;
$$;

-- A page opened before this update still asks this way.
create or replace function public.app_sales_today(only_mine boolean)
returns jsonb
language sql
volatile
security definer
set search_path = ''
as $$
  select t.data || jsonb_build_object('notesDue', t.data -> 'results')
  from (select public.app_sales_today(case when only_mine then (select auth.uid()) end) as data) t;
$$;

-- For the lights in the menu, the pop up before a meeting and the question after it. Every page asks for this.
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
        'mine', coalesce(me.id = any(private.sales_meeting_people(m)), false),
        'canFill', me.every or coalesce(me.id = m.host_id, false),
        'later', m.later ->> me.id::text
      ) order by m.starts_at)
      from public.app_sales_meetings m
      join public.app_sales_people p on p.id = m.person_id and p.archived_at is null
      where m.status = 'booked' and m.starts_at < now() + interval '2 days'
        and case when m.ends_at > now() then me.every or me.id = any(private.sales_meeting_people(m))
          else m.ends_at > now() - interval '14 days' and (me.every or me.id = m.host_id) end
    ), '[]'::jsonb),
    'action', case when private.can_see('sales_meetings') then (
      select count(*) from public.app_sales_meetings m
      join public.app_sales_people p on p.id = m.person_id and p.archived_at is null
      where m.status <> 'cancelled' and m.starts_at <= now()
        and private.sales_in_scope(p, me.f) and private.sales_needs(m, p) is not null
    ) else 0 end
  )
  from public.app_sales_settings s
  cross join lateral (
    select (select auth.uid()) as id, private.is_owner() as every, private.sales_scope('{}') as f offset 0
  ) me
  where s.id and (private.can_see('sales_today') or private.can_see('sales_meetings'));
$$;

-- The history of a lead goes with its page. A lead of someone else has no page.
create or replace function public.app_sales_person(target uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_sales();
  if not private.sales_sees(target) then return null; end if;
  return (
    select jsonb_build_object(
      'person', private.sales_person_json(p),
      'notes', p.notes, 'notesRev', p.notes_rev, 'notesBy', private.sales_name(p.notes_by), 'notesAt', p.notes_at,
      'meetings', coalesce((
        select jsonb_agg(private.sales_meeting_json(m) order by m.starts_at desc)
        from public.app_sales_meetings m where m.person_id = p.id
      ), '[]'::jsonb),
      'steps', private.sales_steps_of(p.id),
      'files', private.sales_files_of(p.id),
      'events', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', e.id, 'kind', e.kind, 'title', e.title, 'body', left(e.body, 400),
          'by', private.sales_name(e.actor_id), 'at', e.created_at, 'meetingId', e.meeting_id
        ) order by e.id desc)
        from (
          select * from public.app_sales_events x
          where x.person_id = p.id and x.kind not in ('star', 'context') order by x.id desc limit 100
        ) e
      ), '[]'::jsonb)
    )
    from public.app_sales_people p where p.id = target and p.archived_at is null
  );
end;
$$;

-- Adding someone the team already has says who and when. Only whoever may open that lead gets the link to it.
do $$
declare
  item record;
  code text;
begin
  for item in select * from (values
    ('private.sales_save_person(uuid, jsonb)',
      '      raise exception ''person_exists:%'', twin using errcode = ''P0001'';',
      '      raise exception ''%'', case when private.sales_sees(twin) then ''person_exists:'' || twin || '':'' else '''' end' || E'\n'
        || '        || (select private.sales_contact_line(q) from public.app_sales_people q where q.id = twin) using errcode = ''P0001'';'),
    ('public.app_sales_import_matches(text[], text[])',
      '''url'', m.url, ''id'', p.id, ''fullName'', p.full_name, ''company'', p.company,' || E'\n' || '      ''campaign'', c.name, ''stage'', p.stage',
      '''url'', m.url, ''id'', case when private.sales_sees(p.id) then p.id end, ''fullName'', p.full_name, ''company'', p.company,' || E'\n'
        || '      ''campaign'', case when private.sales_sees(p.id) then c.name end,' || E'\n'
        || '      ''stage'', case when private.sales_sees(p.id) then p.stage end, ''contact'', private.sales_contact_line(p)'),
    ('public.app_sales_import(uuid, text, jsonb, jsonb)',
      '      and p.archived_at is null' || E'\n' || '    returning p.id',
      '      and p.archived_at is null and private.sales_sees(p.id)' || E'\n' || '    returning p.id'),
    ('public.app_sales_board(jsonb, integer)', E'  return (\n    with hits as', E'  filters := private.sales_scope(filters);\n  return (\n    with hits as'),
    ('public.app_sales_leads(jsonb, text, integer, integer)', E'  return jsonb_build_object(\n    ''total''', E'  filters := private.sales_scope(filters);\n  return jsonb_build_object(\n    ''total'''),
    ('public.app_sales_warm_leads(jsonb, integer, integer)', 'every jsonb := filters ||', 'every jsonb := private.sales_scope(filters) ||'),
    ('public.app_sales_find(text, uuid, integer, integer)', 'filters jsonb := jsonb_strip_nulls(jsonb_build_object(''search'', nullif(btrim(query), ''''), ''campaign'', campaign))',
      'filters jsonb := private.sales_scope(jsonb_strip_nulls(jsonb_build_object(''search'', nullif(btrim(query), ''''), ''campaign'', campaign)))'),
    ('public.app_sales_options()', '        from public.app_sales_campaigns x' || E'\n',
      '        from public.app_sales_campaigns x' || E'\n'
        || '        where private.is_owner() or (select auth.uid()) = any(x.member_ids) or exists (' || E'\n'
        || '          select 1 from public.app_sales_people p' || E'\n'
        || '          where p.campaign_id = x.id and p.archived_at is null' || E'\n'
        || '            and (p.owner_id = (select auth.uid()) or mine.f -> ''shared'' ? p.id::text)' || E'\n'
        || '        )' || E'\n'),
    ('public.app_sales_options()', '    from public.app_sales_settings s where s.id' || E'\n',
      '    from public.app_sales_settings s cross join lateral (select private.sales_scope(''{}'') as f offset 0) mine where s.id' || E'\n'),
    -- Whoever makes a campaign is in it.
    ('public.app_sales_save_campaign(uuid, jsonb)', '(id, name, profile_name)', '(id, name, profile_name, member_ids)'),
    ('public.app_sales_save_campaign(uuid, jsonb)', 'left(coalesce(btrim(payload ->> ''profileName''), ''''), 120)' || E'\n  )',
      'left(coalesce(btrim(payload ->> ''profileName''), ''''), 120), array[(select auth.uid())]' || E'\n  )'),
    ('public.app_sales_delete_campaign(uuid)', E'  if c.archived_at is null then',
      E'  if not private.is_owner() and exists (\n    select 1 from public.app_sales_people p\n    where p.campaign_id = target and p.archived_at is null and p.owner_id is distinct from (select auth.uid())\n  ) then\n'
        || E'    raise exception ''Other people have leads in this campaign. Ask a Super Admin.'' using errcode = ''P0001'';\n  end if;\n  if c.archived_at is null then'),
    -- Only who may add the result marks a meeting done.
    ('public.app_sales_finish_meeting(uuid)', E'  if m.starts_at > now() then',
      E'  if not private.sales_can_fill(m) then\n    raise exception ''Only who took the meeting or a Super Admin can mark it done.'' using errcode = ''P0001'';\n  end if;\n  if m.starts_at > now() then'),
    ('public.app_sales_save_transcript(uuid, jsonb, integer)', 'if filled and m.status = ''booked''', 'if filled and private.sales_can_fill(m) and m.status = ''booked'''),
    ('private.sales_move(uuid, text, jsonb)', 'and x.status = ''booked'' and x.starts_at <= now();', 'and x.status = ''booked'' and x.starts_at <= now() and private.sales_can_fill(x);')
  ) v(fn, before, after)
  loop
    code := pg_get_functiondef(item.fn::regprocedure);
    if position(item.before in code) = 0 then
      raise exception 'Not found in %: %', item.fn, item.before;
    end if;
    execute replace(code, item.before, item.after);
  end loop;

  -- Everything that opens or changes one lead first asks whether this person may.
  for item in select * from (values
    ('app_sales_add_note', 'private.sales_guard(target)'), ('app_sales_log_message', 'private.sales_guard(target)'),
    ('app_sales_move', 'private.sales_guard(target)'), ('app_sales_remove_person', 'private.sales_guard(target)'),
    ('app_sales_save_notes', 'private.sales_guard(target)'), ('app_sales_save_person', 'private.sales_guard(target)'),
    ('app_sales_set_owner', 'private.sales_guard(target)'), ('app_sales_set_star', 'private.sales_guard(target)'),
    ('app_sales_set_temperature', 'private.sales_guard(target)'), ('app_sales_set_warm', 'private.sales_guard(target)'),
    ('app_sales_share_notes', 'private.sales_guard(target)'), ('app_sales_book', 'private.sales_guard(target)'),
    ('app_sales_link_event', 'private.sales_guard(target)'), ('app_sales_notes', 'private.sales_guard(target)'),
    ('app_sales_add_file', 'private.sales_guard(person_id)'), ('app_sales_save_step', 'private.sales_guard(person_id)'),
    ('app_sales_cancel', 'private.sales_guard_meeting(target)'), ('app_sales_finish_meeting', 'private.sales_guard_meeting(target)'),
    ('app_sales_no_show', 'private.sales_guard_meeting(target)'), ('app_sales_reschedule', 'private.sales_guard_meeting(target)'),
    ('app_sales_save_brief', 'private.sales_guard_meeting(target)'), ('app_sales_save_transcript', 'private.sales_guard_meeting(target)'),
    ('app_sales_share_brief', 'private.sales_guard_meeting(target)'), ('app_sales_unlink_event', 'private.sales_guard_meeting(target)'),
    ('app_sales_change_lead', 'private.sales_guard_meeting(target); perform private.sales_guard(person)'),
    ('app_sales_meeting', 'private.sales_guard_meeting(target)'),
    ('app_sales_remove_step', 'private.sales_guard((select x.person_id from public.app_sales_steps x where x.id = target))'),
    ('app_sales_remove_file', 'private.sales_guard((select x.person_id from public.app_sales_files x where x.id = target))'),
    ('app_sales_file_path', 'private.sales_guard((select x.person_id from public.app_sales_files x where x.id = target))')
  ) v(fn, ask)
  loop
    select pg_get_functiondef(p.oid) into strict code from pg_catalog.pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname = item.fn;
    if code !~ 'perform private\.require_sales\([^)]*\);' then
      raise exception 'No access check in %', item.fn;
    end if;
    execute regexp_replace(code, '(perform private\.require_sales\([^)]*\);)', E'\\1\n  perform ' || item.ask || ';');
  end loop;
end;
$$;

-- A Bulk change of a lead's profile or campaign has no function of its own to ask.
do $$
declare
  code text := pg_get_functiondef('public.app_sales_bulk(uuid[], jsonb)'::regprocedure);
  before constant text := '      case change ->> ''kind''';
begin
  if position(before in code) = 0 then raise exception 'The bulk change is not where it was.'; end if;
  execute replace(code, before, E'      perform private.sales_guard(target);\n' || before);
end;
$$;

-- The old notes form is gone, its place is taken by app_sales_save_result.
drop function if exists public.app_sales_save_meeting(uuid, text, text);
drop function if exists private.sales_open_call(uuid);

-- Files follow the lead they belong to.
create or replace function private.sales_sees_file(path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case when split_part(path, '/', 1) ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    private.sales_sees(split_part(path, '/', 1)::uuid)
    or not exists (select 1 from public.app_sales_people p where p.id = split_part(path, '/', 1)::uuid)
  else private.is_owner() end;
$$;
revoke all on function private.sales_sees_file(text) from public, anon;
grant execute on function private.sales_sees_file(text) to authenticated;

drop policy if exists "sales_files_select" on storage.objects;
create policy "sales_files_select" on storage.objects for select to authenticated
  using (bucket_id = 'app-sales-files' and (select private.can_sell()) and private.sales_sees_file(name));
drop policy if exists "sales_files_insert" on storage.objects;
create policy "sales_files_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'app-sales-files' and (select private.can_sell()) and private.sales_sees_file(name));
drop policy if exists "sales_files_delete" on storage.objects;
create policy "sales_files_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'app-sales-files' and (select private.can_sell()) and private.sales_sees_file(name));

-- A parked lead comes back on its date. A no show with no answer after the last try goes to Dormant.
create or replace function private.sales_wake()
returns void
language plpgsql
security definer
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
    -- It waits on Alerts like any other step.
    insert into public.app_sales_steps (person_id, title, side, owner_id, due_on, kind)
    select lead.id, 'Get back to them', 'ours', lead.owner_id, private.sales_today(), 'task'
    where not exists (
      select 1 from public.app_sales_steps s where s.person_id = lead.id and s.done_at is null and s.archived_at is null
    );
    insert into public.app_notifications (profile_id, kind, title, href)
    select lead.owner_id, 'sales_follow_up', left('Time to get back to ' || lead.full_name, 160), '/sales/people/' || lead.id
    where private.in_sales(lead.owner_id);
  end loop;
  for lead in
    update public.app_sales_people p
    set stage = 'dormant'
    where p.stage = 'meeting_booked' and p.archived_at is null and private.sales_flag(p) = 'no_show'
      and not exists (
        select 1 from public.app_sales_steps s where s.person_id = p.id and s.done_at is null and s.archived_at is null
      )
      and exists (
        select 1 from public.app_sales_steps s, public.app_sales_settings x
        where s.person_id = p.id and s.kind = 'rebook' and s.archived_at is null and x.id
          and s.follow_number = cardinality(x.rebook_days) and s.done_at is not null
          and (s.done_at at time zone x.timezone)::date < private.sales_today()
          and s.meeting_id = (
            select m.id from public.app_sales_meetings m
            where m.person_id = p.id and m.status = 'no_show' order by m.starts_at desc limit 1
          )
      )
    returning p.id
  loop
    insert into public.app_sales_events (person_id, kind, title)
    values (lead.id, 'stage', 'No answer after the last try, moved to Dormant');
  end loop;
end;
$$;

-- The five minute job

create or replace function public.app_sales_reminders()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.app_sales_settings;
  today date;
  morning boolean;
  m public.app_sales_meetings;
  step public.app_sales_steps;
  soon jsonb := '[]'::jsonb;
  results jsonb := '[]'::jsonb;
  hot jsonb := '[]'::jsonb;
  digest jsonb := '[]'::jsonb;
  who record;
  name text;
  total integer;
  lines text;
  listed jsonb;
  follow_ups integer;
  only_one boolean;
  waiting uuid[];
begin
  perform pg_advisory_xact_lock(hashtext('app_sales_reminders'));
  perform private.sales_wake();
  update public.app_sales_settings set jobs_ran_at = now() where id returning * into s;
  today := private.sales_today();
  morning := to_char(now() at time zone s.timezone, 'HH24:MI') >= s.digest_time;

  for m in
    update public.app_sales_meetings x set reminded_at = now()
    where x.status = 'booked' and x.reminded_at is null
      and x.starts_at > now() and x.starts_at <= now() + make_interval(mins => s.remind_minutes)
      and x.starts_at - x.scheduled_at > make_interval(mins => s.remind_minutes)
    returning x.*
  loop
    select coalesce(nullif(p.full_name, ''), 'a lead') into name from public.app_sales_people p where p.id = m.person_id;
    perform private.sales_tell(private.sales_meeting_people(m), 'sales_meeting_soon',
      'Meeting with ' || name || ' at ' || to_char(m.starts_at at time zone s.timezone, 'FMHH12:MI AM'),
      'Read the context before you join.', '/sales/meetings/' || m.id);
    soon := soon || jsonb_build_array(private.sales_meeting_json(m) || jsonb_build_object('hostId', m.host_id));
  end loop;

  -- How did it go? Asked at the end, an hour later, and the next morning by email too.
  for m in
    select x.* from public.app_sales_meetings x
    join public.app_sales_people p on p.id = x.person_id and p.archived_at is null
    where x.status = 'booked' and x.ends_at <= now() and x.ends_at > now() - interval '14 days'
      and (x.told_morning_at is null or x.later <> '{}'::jsonb)
    order by x.ends_at
    for update of x
  loop
    select coalesce(nullif(p.full_name, ''), 'a lead') into name from public.app_sales_people p where p.id = m.person_id;
    if m.told_morning_at is null and morning and (m.ends_at at time zone s.timezone)::date < today then
      waiting := private.sales_fillers(m);
      update public.app_sales_meetings x
      set told_end_at = coalesce(x.told_end_at, now()), told_hour_at = coalesce(x.told_hour_at, now()), told_morning_at = now(), later = '{}'
      where x.id = m.id;
      perform private.sales_tell(waiting, 'sales_notes_due', 'The meeting with ' || name || ' still has no result',
        'It was ' || private.sales_day(m.starts_at) || '. Say how it went.', '/sales/meetings/' || m.id || '?result=' || m.id);
      results := results || jsonb_build_array(private.sales_meeting_json(m) || jsonb_build_object('to', private.sales_inboxes(waiting)));
      continue;
    end if;
    waiting := null;
    if m.told_end_at is null then
      waiting := private.sales_fillers(m);
      update public.app_sales_meetings x
      set told_end_at = now(), told_hour_at = case when m.ends_at <= now() - interval '1 hour' then now() end
      where x.id = m.id;
    elsif m.told_hour_at is null and m.ends_at <= now() - interval '1 hour' then
      -- Whoever pressed Remind me later gets their own hour.
      waiting := array(select f from unnest(private.sales_fillers(m)) f where not m.later ? f::text);
      update public.app_sales_meetings x set told_hour_at = now() where x.id = m.id;
    end if;
    waiting := coalesce(waiting, '{}') || array(
      select l.key::uuid from jsonb_each_text(m.later) l where l.value::timestamptz <= now()
    );
    if cardinality(waiting) > 0 then
      update public.app_sales_meetings x set later = coalesce((
        select jsonb_object_agg(l.key, l.value) from jsonb_each(x.later) l where (l.value #>> '{}')::timestamptz > now()
      ), '{}'::jsonb) where x.id = m.id;
      perform private.sales_tell(waiting, 'sales_notes_due', 'How did the meeting with ' || name || ' go?',
        'Add the result, it takes 2 minutes.', '/sales/meetings/' || m.id || '?result=' || m.id);
    end if;
  end loop;

  -- Remind me
  for step in
    update public.app_sales_steps x set told_at = now()
    where x.remind_at <= now() and x.told_at is null and x.done_at is null and x.archived_at is null
    returning x.*
  loop
    select coalesce(nullif(p.full_name, ''), 'a lead') into name from public.app_sales_people p
    where p.id = step.person_id and p.archived_at is null;
    if name is not null then
      perform private.sales_tell(array[step.owner_id], 'sales_follow_up', 'Message ' || name || ' today',
        case when step.title = 'Follow up' then 'You asked to be reminded.' else step.title end, '/sales/people/' || step.person_id);
    end if;
  end loop;

  -- A hot lead nobody touched for three days, once until something happens.
  if morning then
    for who in
      select p.id, p.full_name, p.company, p.owner_id, last.at
      from public.app_sales_people p
      cross join lateral (
        select coalesce(max(e.created_at), p.created_at) as at from public.app_sales_events e where e.person_id = p.id
      ) last
      where p.temperature = 'hot' and p.archived_at is null and not private.sales_follow_ends(p.stage)
        and not private.sales_upcoming(p.id) and last.at <= now() - interval '3 days'
        and (p.hot_told_at is null or p.hot_told_at < last.at)
    loop
      update public.app_sales_people p set hot_told_at = now() where p.id = who.id;
      waiting := array(
        select p.id from public.app_profiles p
        where p.is_active and p.archived_at is null and (p.role = 'owner' or p.id = who.owner_id)
      );
      perform private.sales_tell(waiting, 'sales_follow_up',
        coalesce(nullif(who.full_name, ''), 'A lead') || ' is hot and has gone quiet',
        'Nothing has happened since ' || to_char(who.at at time zone s.timezone, 'FMDD Mon') || '. Plan the next step.', '/sales/people/' || who.id);
      hot := hot || jsonb_build_array(jsonb_build_object(
        'id', who.id, 'name', who.full_name, 'company', who.company, 'owner', private.sales_name(who.owner_id),
        'quietSince', who.at, 'to', private.sales_inboxes(waiting)));
    end loop;
  end if;

  if s.digest_on is distinct from today and morning then
    update public.app_sales_settings set digest_on = today where id;
    -- Due today goes to the step owner, a follow up to the lead owner too. Overdue, or promised by them, also reaches the host.
    for who in
      with due as (
        select st.*, p.owner_id as lead_owner, st.due_on < today as late
        from public.app_sales_steps st
        join public.app_sales_people p on p.id = st.person_id and p.archived_at is null and p.stage <> 'dormant'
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
          where t.profile_id = pr.id and st.kind not in ('task', 'send')) as follow_ups,
        coalesce((select g.total from messages g where g.profile_id = pr.id), 0) as messages
      from public.app_profiles pr
      join auth.users u on u.id = pr.id
      where private.in_sales(pr.id)
        and (exists (select 1 from told t where t.profile_id = pr.id) or exists (select 1 from messages g where g.profile_id = pr.id))
    loop
      -- A reminder for today sends its own alert, so here it is only in the email.
      select coalesce(jsonb_agg(x.item order by x.place), '[]'::jsonb),
        count(*) filter (where x.item ->> 'kind' not in ('task', 'send'))
      into listed, follow_ups
      from jsonb_array_elements(who.steps) with ordinality x(item, place)
      where (x.item ->> 'late')::boolean or x.item ->> 'remindAt' is null;
      total := jsonb_array_length(listed);
      only_one := total = 1 and who.messages = 0;
      digest := digest || jsonb_build_array(jsonb_build_object(
        'name', who.name, 'email', who.email, 'steps', who.steps, 'late', who.late, 'followUps', who.follow_ups, 'messages', who.messages));
      continue when total = 0 and who.messages = 0;
      -- Names the first four, so the phone already says who to follow up.
      select string_agg(coalesce(nullif(x.item ->> 'name', ''), 'A lead') || ': ' || (x.item ->> 'title')
        || coalesce(' (' || nullif(x.item ->> 'parent', '') || ')', '')
        || coalesce(' to ' || nullif(x.item ->> 'sendTo', ''), ''), E'\n' order by x.place)
      into lines
      from jsonb_array_elements(listed) with ordinality x(item, place)
      where x.place <= 4;
      perform private.sales_tell(array[who.id], 'sales_follow_up',
        case when only_one then case when who.late > 0 then 'Overdue' else 'Due today' end
        else 'Today: ' || concat_ws(', ',
          case follow_ups when 0 then null when 1 then '1 follow up' else follow_ups || ' follow ups' end,
          case total - follow_ups when 0 then null when 1 then '1 action item'
            else (total - follow_ups) || ' action items' end,
          case when who.late > 0 then who.late || ' overdue' end,
          case who.messages when 0 then null when 1 then '1 message to send' else who.messages || ' messages to send' end) end,
        lines || case when total > 4 then E'\nand ' || (total - 4) || ' more' else '' end,
        case when only_one then '/sales/people/' || (listed -> 0 ->> 'personId') else '/sales' end);
    end loop;
  end if;
  -- The email job from before this update still reads notes.
  return jsonb_build_object('soon', soon, 'notes', '[]'::jsonb, 'results', results, 'hot', hot, 'digest', digest, 'timezone', s.timezone);
end;
$$;

-- Rights

revoke all on function
  private.sales_sees(uuid), private.sales_guard(uuid), private.sales_guard_meeting(uuid), private.sales_scope(jsonb),
  private.sales_in_scope(public.app_sales_people, jsonb), private.sales_can_fill(public.app_sales_meetings),
  private.sales_fillers(public.app_sales_meetings), private.sales_inboxes(uuid[]), private.sales_flag(public.app_sales_people),
  private.sales_misses(uuid), private.sales_doc_text(jsonb), private.sales_needs(public.app_sales_meetings, public.app_sales_people),
  private.sales_contact_line(public.app_sales_people), private.sales_rebook(public.app_sales_meetings),
  private.sales_rebook_over(uuid), private.sales_finish(uuid, boolean), private.sales_set_next(uuid, uuid, jsonb)
from public;

revoke all on function
  public.app_sales_save_result(uuid, jsonb), public.app_sales_result_later(uuid), public.app_sales_set_next(uuid, jsonb),
  public.app_sales_remind(uuid, uuid, date, text, text), public.app_sales_move_step(uuid, date),
  public.app_sales_campaign_list(uuid), public.app_sales_set_members(uuid, uuid[]),
  public.app_sales_meeting_list(text, jsonb, integer, integer),
  public.app_sales_calendar(timestamptz, timestamptz, uuid), public.app_sales_today(uuid), public.app_sales_today(boolean)
from public, anon, service_role;
grant execute on function
  public.app_sales_save_result(uuid, jsonb), public.app_sales_result_later(uuid), public.app_sales_set_next(uuid, jsonb),
  public.app_sales_remind(uuid, uuid, date, text, text), public.app_sales_move_step(uuid, date),
  public.app_sales_campaign_list(uuid), public.app_sales_set_members(uuid, uuid[]),
  public.app_sales_meeting_list(text, jsonb, integer, integer),
  public.app_sales_calendar(timestamptz, timestamptz, uuid), public.app_sales_today(uuid), public.app_sales_today(boolean)
to authenticated;
