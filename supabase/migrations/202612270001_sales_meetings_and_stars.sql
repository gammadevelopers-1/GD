-- Sales: a meeting stars its lead, a missed meeting moves the lead to Reschedule,
-- meetings have a title, and stars, notes and worked leads no longer get lost.

alter table public.app_sales_people
  drop constraint if exists app_sales_people_stage_check,
  add constraint app_sales_people_stage_check check (stage in (
    'sourced', 'request_sent', 'connected', 'messaged', 'replied', 'meeting_booked', 'reschedule',
    'meeting_done', 'proposal_sent', 'won', 'lost', 'nurture', 'dormant'
  )),
  add column if not exists star_by uuid references public.app_profiles(id) on delete set null,
  add column if not exists star_changed_at timestamptz,
  -- Its campaign was deleted. It comes back as it was when the same profile is imported again.
  add column if not exists kept boolean not null default false,
  add column if not exists notes_rev integer not null default 0,
  add column if not exists notes_by uuid references public.app_profiles(id) on delete set null,
  add column if not exists notes_at timestamptz;

alter table public.app_sales_meetings
  add column if not exists title text not null default '' check (char_length(title) <= 200),
  add column if not exists brief_rev integer not null default 0,
  add column if not exists brief_by uuid references public.app_profiles(id) on delete set null,
  add column if not exists brief_at timestamptz,
  add column if not exists transcript_rev integer not null default 0,
  add column if not exists transcript_by uuid references public.app_profiles(id) on delete set null,
  add column if not exists transcript_at timestamptz;

alter table public.app_sales_events
  drop constraint if exists app_sales_events_kind_check,
  add constraint app_sales_events_kind_check check (kind in (
    'added', 'note', 'message_sent', 'message_received', 'stage', 'temperature',
    'context', 'owner', 'meeting', 'step', 'file', 'star'
  ));

-- What was written on a meeting before it was unlinked, for when it is linked again.
create table if not exists public.app_sales_unlinked (
  event_id text not null,
  person_id uuid not null references public.app_sales_people(id) on delete cascade,
  brief jsonb not null,
  transcript jsonb not null,
  saved_at timestamptz,
  saved_by uuid references public.app_profiles(id) on delete set null,
  step_ids uuid[] not null default '{}',
  file_ids uuid[] not null default '{}',
  removed_by uuid references public.app_profiles(id) on delete set null,
  removed_at timestamptz not null default now(),
  primary key (event_id, person_id)
);
alter table public.app_sales_unlinked enable row level security;
revoke all on table public.app_sales_unlinked from public, anon, authenticated, service_role;

create or replace function private.sales_rank(stage text)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case stage when 'reschedule' then 6 else coalesce(array_position(array[
    'sourced', 'request_sent', 'connected', 'messaged', 'replied',
    'meeting_booked', 'meeting_done', 'proposal_sent', 'won'
  ], stage), 0) end;
$$;

create or replace function private.sales_stage_label(stage text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case stage when 'meeting_booked' then 'Meeting' when 'reschedule' then 'Reschedule meeting'
    else upper(left(stage, 1)) || replace(substr(stage, 2), '_', ' ') end;
$$;

create or replace function private.sales_person_saving()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  new.linkedin_id := coalesce(new.linkedin_id, private.sales_linkedin_id(substring(new.linkedin_url from '/(?:in|sales/lead)/(ACw[A-Za-z0-9_-]+)')));
  if tg_op = 'UPDATE' and old.kept and old.archived_at is not null and new.archived_at is null then
    new.stage := old.stage;
    new.kept := false;
  end if;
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

-- Stars. Every change keeps who did it.

create or replace function private.sales_star(target uuid, turn_on boolean, to_top boolean default false)
returns void
language plpgsql
set search_path = ''
as $$
declare
  p public.app_sales_people;
begin
  select * into p from public.app_sales_people x where x.id = target and x.archived_at is null for update;
  if p.id is null then
    raise exception 'This person is no longer here.' using errcode = 'P0001';
  end if;
  if (p.starred_at is not null) = turn_on then
    if turn_on and to_top then
      update public.app_sales_people set starred_at = now() where id = target;
    end if;
    return;
  end if;
  update public.app_sales_people
  set starred_at = case when turn_on then now() end, star_by = (select auth.uid()), star_changed_at = now()
  where id = target;
  perform private.sales_log(target, 'star',
    case when turn_on then 'Starred by ' else 'Unstarred by ' end || coalesce(private.actor_name(), 'the portal'));
end;
$$;

create or replace function public.app_sales_set_star(target uuid, starred boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_sales();
  perform private.sales_star(target, coalesce(starred, false));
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
    'companyLinkedinUrl', p.company_linkedin_url, 'companyWebsite', p.company_website,
    'callPrep', p.call_prep, 'starred', p.starred_at is not null,
    'starBy', private.sales_name(p.star_by), 'starChangedAt', p.star_changed_at,
    'profileId', p.profile_id, 'campaignId', p.campaign_id, 'ownerId', p.owner_id,
    'lastMessageOn', p.last_message_on, 'proposalSentOn', p.proposal_sent_on,
    'wonOn', p.won_on, 'lostOn', p.lost_on, 'missing', private.sales_missing(p),
    'shareToken', p.share_token
  );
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
    'host', private.sales_name(m.host_id), 'bookedBy', private.sales_name(m.booked_by),
    'context', m.context, 'brief', m.brief, 'notes', m.notes, 'outcome', m.outcome,
    'briefRev', m.brief_rev, 'briefBy', private.sales_name(m.brief_by), 'briefAt', m.brief_at,
    'savedAt', m.saved_at, 'savedBy', private.sales_name(m.saved_by),
    'cancelReason', m.cancel_reason,
    'meetUrl', m.meet_url, 'googleLink', m.google_link,
    'googleEventId', m.google_event_id, 'linked', private.sales_linked(m),
    'syncState', m.sync_state, 'syncError', m.sync_error,
    'shareToken', m.share_token,
    'name', p.full_name, 'company', p.company, 'temperature', p.temperature,
    'timezone', p.timezone, 'email', p.email, 'stage', p.stage,
    'alsoTold', coalesce((
      select jsonb_agg(private.sales_name(a) order by private.sales_name(a)) from unnest(m.also_ids) a
    ), '[]'::jsonb)
  )
  from public.app_sales_people p where p.id = m.person_id;
$$;

-- A lead with a meeting goes to the top with a star, and its stage follows.
create or replace function private.sales_has_meeting(target uuid, held boolean default false)
returns void
language plpgsql
set search_path = ''
as $$
begin
  perform private.sales_star(target, true, true);
  update public.app_sales_people p
  set stage = case when held then 'meeting_done' else 'meeting_booked' end
  where p.id = target and private.sales_rank(p.stage) <= 6;
end;
$$;

-- Booking

drop function if exists public.app_sales_book(uuid, jsonb, timestamptz, timestamptz, jsonb, uuid[]);

create or replace function public.app_sales_book(
  target uuid,
  person jsonb,
  slot_start timestamptz,
  slot_end timestamptz,
  brief jsonb default '[]'::jsonb,
  also uuid[] default '{}',
  title text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.app_sales_people;
  m public.app_sales_meetings;
  name text;
begin
  perform private.require_sales();
  if slot_end <= slot_start or slot_end > slot_start + interval '8 hours' then
    raise exception 'Pick a length up to 8 hours.' using errcode = 'P0001';
  end if;
  perform private.sales_check_slot(slot_start, slot_end);

  p := private.sales_save_person(target, person);
  name := coalesce(nullif(p.full_name, ''), 'a lead');
  if private.sales_upcoming(p.id) then
    raise exception '% already has a meeting booked. Reschedule that one.', coalesce(nullif(p.full_name, ''), 'This lead') using errcode = 'P0001';
  end if;

  insert into public.app_sales_meetings (person_id, title, starts_at, ends_at, host_id, booked_by, context, brief, also_ids, stage_before)
  select p.id, left(btrim(coalesce(app_sales_book.title, '')), 200), slot_start, slot_end, s.host_id, (select auth.uid()), private.sales_context(p),
    case when jsonb_typeof(app_sales_book.brief) = 'object' then app_sales_book.brief else '{"type":"doc","content":[]}'::jsonb end,
    array(select distinct a from unnest(also) a where private.in_sales(a)),
    p.stage
  from public.app_sales_settings s where s.id
  returning * into m;

  perform private.sales_has_meeting(p.id);
  perform private.sales_log(p.id, 'meeting',
    case when p.stage = 'reschedule' then 'Meeting rescheduled to ' else 'Meeting booked for ' end || private.sales_day(slot_start), null, m.id);
  perform private.sales_tell(private.sales_meeting_people(m), 'sales_meeting',
    case when p.stage = 'reschedule' then 'Meeting with ' || name || ' rescheduled' else 'Meeting booked with ' || name end,
    private.sales_day(slot_start), '/sales/meetings/' || m.id);
  return private.sales_meeting_json(m);
end;
$$;

revoke all on function public.app_sales_book(uuid, jsonb, timestamptz, timestamptz, jsonb, uuid[], text) from public, anon, service_role;
grant execute on function public.app_sales_book(uuid, jsonb, timestamptz, timestamptz, jsonb, uuid[], text) to authenticated;

-- Linking a Google Calendar event

-- Who each event is linked to already.
create or replace function public.app_sales_linked_events(ids text[])
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_sales();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'eventId', m.google_event_id, 'meetingId', m.id, 'personId', p.id, 'name', p.full_name
    ))
    from public.app_sales_meetings m
    join public.app_sales_people p on p.id = m.person_id and p.archived_at is null
    where m.google_event_id = any(coalesce(ids, '{}')) and m.status <> 'cancelled'
  ), '[]'::jsonb);
end;
$$;

create or replace function private.sales_unlink(m public.app_sales_meetings)
returns text
language plpgsql
set search_path = ''
as $$
declare
  back text;
begin
  insert into public.app_sales_unlinked as u
    (event_id, person_id, brief, transcript, saved_at, saved_by, step_ids, file_ids, removed_by)
  values (m.google_event_id, m.person_id, m.brief, m.transcript, m.saved_at, m.saved_by,
    array(select s.id from public.app_sales_steps s where s.meeting_id = m.id),
    array(select f.id from public.app_sales_files f where f.meeting_id = m.id),
    (select auth.uid()))
  on conflict (event_id, person_id) do update
    set brief = excluded.brief, transcript = excluded.transcript,
      saved_at = excluded.saved_at, saved_by = excluded.saved_by,
      step_ids = excluded.step_ids, file_ids = excluded.file_ids,
      removed_by = excluded.removed_by, removed_at = now();

  delete from public.app_sales_meetings where id = m.id;
  if not private.sales_upcoming(m.person_id) and coalesce(m.stage_before, 'meeting_booked') <> 'meeting_booked' then
    update public.app_sales_people p set stage = m.stage_before
    where p.id = m.person_id and p.stage in ('meeting_booked', 'reschedule') and p.stage <> m.stage_before
    returning p.stage into back;
  end if;
  return back;
end;
$$;

create or replace function public.app_sales_link_event(target uuid, payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.app_sales_people;
  m public.app_sales_meetings;
  gone public.app_sales_meetings;
  was public.app_sales_unlinked;
  event_id text := btrim(coalesce(payload ->> 'eventId', ''));
  slot_start timestamptz := (payload ->> 'startsAt')::timestamptz;
  slot_end timestamptz := (payload ->> 'endsAt')::timestamptz;
  taken text;
begin
  perform private.require_sales();
  if event_id !~ '^[A-Za-z0-9_]+$' or char_length(event_id) not between 5 and 1024
     or slot_start is null or slot_end is null then
    raise exception 'That event is no longer in Google Calendar.' using errcode = 'P0001';
  end if;
  if slot_end <= slot_start or slot_end > slot_start + interval '8 hours' then
    raise exception 'Only events up to 8 hours long can be linked.' using errcode = 'P0001';
  end if;

  select * into p from public.app_sales_people x where x.id = target and x.archived_at is null for update;
  if p.id is null then
    raise exception 'This lead is no longer here.' using errcode = 'P0001';
  end if;

  select coalesce(nullif(x.full_name, ''), 'another lead') into taken
  from public.app_sales_meetings y join public.app_sales_people x on x.id = y.person_id and x.archived_at is null
  where y.google_event_id = event_id and y.status <> 'cancelled'
  limit 1;
  if taken is not null then
    raise exception 'That event is already linked to %.', taken using errcode = 'P0001';
  end if;
  if slot_end > now() and private.sales_upcoming(p.id) then
    raise exception '% already has a meeting booked.', coalesce(nullif(p.full_name, ''), 'This lead') using errcode = 'P0001';
  end if;

  -- A removed lead lets go of the event.
  for gone in
    select * from public.app_sales_meetings y where y.google_event_id = event_id and y.status <> 'cancelled'
  loop
    perform private.sales_unlink(gone);
  end loop;

  insert into public.app_sales_meetings (
    person_id, title, starts_at, ends_at, host_id, booked_by, context, brief,
    google_event_id, google_link, meet_url, sync_state,
    confirmed_start, notes_reminded_at, stage_before
  )
  select p.id, left(btrim(coalesce(payload ->> 'title', '')), 200), slot_start, slot_end, s.host_id, (select auth.uid()), private.sales_context(p),
    '{"type":"doc","content":[]}'::jsonb,
    event_id, left(payload ->> 'link', 2000), left(payload ->> 'meetUrl', 2000), 'synced',
    -- No "meeting confirmed" email for a meeting the team already has.
    slot_start,
    case when slot_end <= now() then now() end,
    p.stage
  from public.app_sales_settings s where s.id
  returning * into m;

  -- Linked to this lead before: its context, transcript and action items come back.
  delete from public.app_sales_unlinked u where u.event_id = m.google_event_id and u.person_id = p.id returning * into was;
  if was.event_id is not null then
    update public.app_sales_meetings x
    set brief = was.brief, transcript = was.transcript, saved_at = was.saved_at, saved_by = was.saved_by,
      status = case when was.saved_at is not null and slot_start <= now() then 'done' else x.status end
    where x.id = m.id returning * into m;
    update public.app_sales_steps s set meeting_id = m.id where s.id = any(was.step_ids) and s.person_id = p.id;
    update public.app_sales_files f set meeting_id = m.id where f.id = any(was.file_ids) and f.person_id = p.id;
  end if;

  perform private.sales_has_meeting(p.id, m.status = 'done');
  perform private.sales_log(p.id, 'meeting', 'Google Calendar event linked, ' || private.sales_day(slot_start), null, m.id);
  return private.sales_meeting_json(m);
end;
$$;

-- Takes the link off. The Google event stays as it is.
create or replace function public.app_sales_unlink_event(target uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.app_sales_meetings;
  back text;
begin
  perform private.require_sales();
  select * into m from public.app_sales_meetings x where x.id = target for update;
  if m.id is null then
    raise exception 'This meeting is no longer here.' using errcode = 'P0001';
  end if;
  if not private.sales_linked(m) then
    raise exception 'Only a meeting linked from Google Calendar can be unlinked.' using errcode = 'P0001';
  end if;

  back := private.sales_unlink(m);
  perform private.sales_log(m.person_id, 'meeting', 'Google Calendar event unlinked, ' || private.sales_day(m.starts_at), null, null);
  if back is not null then
    perform private.sales_log(m.person_id, 'stage', 'Back to ' || private.sales_stage_label(back), null, null);
  end if;
  return m.person_id;
end;
$$;

-- Moves a linked meeting to the right lead, with everything written on it.
create or replace function public.app_sales_change_lead(target uuid, person uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.app_sales_people;
  m public.app_sales_meetings;
  old_lead uuid;
  old_before text;
begin
  perform private.require_sales();
  select * into m from public.app_sales_meetings x where x.id = target for update;
  if m.id is null or m.status = 'cancelled' then
    raise exception 'This meeting is no longer here.' using errcode = 'P0001';
  end if;
  if not private.sales_linked(m) then
    raise exception 'Only a meeting linked from Google Calendar can move to another lead.' using errcode = 'P0001';
  end if;
  select * into p from public.app_sales_people x where x.id = app_sales_change_lead.person and x.archived_at is null for update;
  if p.id is null then
    raise exception 'This lead is no longer here.' using errcode = 'P0001';
  end if;
  if p.id = m.person_id then
    return private.sales_meeting_json(m);
  end if;
  if m.status = 'booked' and m.ends_at > now() and private.sales_upcoming(p.id) then
    raise exception '% already has a meeting booked.', coalesce(nullif(p.full_name, ''), 'This lead') using errcode = 'P0001';
  end if;

  old_lead := m.person_id;
  old_before := m.stage_before;
  update public.app_sales_meetings x
  set person_id = p.id, context = private.sales_context(p), stage_before = p.stage
  where x.id = target returning * into m;
  update public.app_sales_steps s set person_id = p.id where s.meeting_id = m.id;
  update public.app_sales_files f set person_id = p.id where f.meeting_id = m.id;

  if not private.sales_upcoming(old_lead) and old_before is not null then
    update public.app_sales_people x set stage = old_before
    where x.id = old_lead and x.stage in ('meeting_booked', 'reschedule') and x.stage <> old_before;
  end if;
  if m.status <> 'no_show' then
    perform private.sales_has_meeting(p.id, m.status = 'done');
  end if;
  perform private.sales_log(old_lead, 'meeting', left('Meeting moved to ' || coalesce(nullif(p.full_name, ''), 'another lead'), 300));
  perform private.sales_log(p.id, 'meeting', 'Google Calendar event linked, ' || private.sales_day(m.starts_at), null, m.id);
  return private.sales_meeting_json(m);
end;
$$;

revoke all on function public.app_sales_change_lead(uuid, uuid) from public, anon, service_role;
grant execute on function public.app_sales_change_lead(uuid, uuid) to authenticated;

-- A meeting that did not happen

create or replace function private.sales_drop(target uuid, new_status text, title text, reason text)
returns public.app_sales_meetings
language plpgsql
set search_path = ''
as $$
declare
  m public.app_sales_meetings := private.sales_booked_meeting(target);
  me uuid := (select auth.uid());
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

  if new_status = 'no_show' then
    if not private.sales_upcoming(m.person_id) then
      perform private.sales_star(m.person_id, true, true);
      update public.app_sales_people p set stage = 'reschedule'
      where p.id = m.person_id and private.sales_rank(p.stage) between 1 and 6;
    end if;
    -- The whole sales team hears about it, the one who marked it too.
    insert into public.app_notifications (profile_id, actor_id, kind, title, body, href)
    select a.id, me, 'sales_meeting', left(name || ' needs rescheduling', 160),
      'The meeting on ' || private.sales_day(m.starts_at) || ' did not happen', '/sales/people/' || m.person_id
    from public.app_profiles a where private.in_sales(a.id);
  else
    perform private.sales_tell(private.sales_meeting_people(m), 'sales_meeting',
      'Meeting with ' || name || ' cancelled', private.sales_day(m.starts_at), '/sales/people/' || m.person_id);
  end if;
  return m;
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
    raise exception 'The meeting has not started yet.' using errcode = 'P0001';
  end if;
  perform private.sales_drop(target, 'no_show', 'The meeting did not happen', null);
end;
$$;

-- Picking the Reschedule stage by hand answers "Was the meeting held?" too.
create or replace function private.sales_missed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.app_sales_meetings m set status = 'no_show'
  where m.person_id = new.id and m.status = 'booked' and m.ends_at <= now();
  return null;
end;
$$;

drop trigger if exists app_sales_people_missed on public.app_sales_people;
create trigger app_sales_people_missed
  after update of stage on public.app_sales_people
  for each row
  when (old.stage is distinct from new.stage and new.stage = 'reschedule')
  execute function private.sales_missed();

-- Lists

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
    'total', (select count(*) from public.app_sales_people p where private.sales_matches(p, filters) and private.sales_shown(p, filters)),
    'dormant', case when filters ? 'stage' or filters ? 'search' then 0 else (
      select count(*) from public.app_sales_people p
      where private.sales_matches(p, filters || '{"stage": "dormant"}'::jsonb)
    ) end,
    'rows', coalesce((
      select jsonb_agg(private.sales_person_json(p) order by hit.place)
      from (
        select p.*, row_number() over (order by
          p.starred_at is null,
          case when sort = 'newest' then p.starred_at is null or p.stage <> 'reschedule' end,
          case when sort = 'newest' then p.starred_at end desc nulls last,
          case when sort = 'name' then lower(p.full_name) end,
          case when sort = 'company' then lower(p.company) end,
          case when sort = 'stage' then private.sales_rank(p.stage) end desc,
          case when sort = 'moved' then p.stage_at end desc,
          coalesce(p.imported_at, p.created_at) desc, p.import_row, p.created_at desc, p.id
        ) as place
        from public.app_sales_people p
        where private.sales_matches(p, filters) and private.sales_shown(p, filters)
        order by place
        offset greatest(skip, 0) limit least(greatest(take, 1), 1000)
      ) hit
      join public.app_sales_people p on p.id = hit.id
    ), '[]'::jsonb)
  );
end;
$$;

-- Leads of one campaign come in the campaign's own order, a part at a time.
drop function if exists public.app_sales_find(text);

create or replace function public.app_sales_find(
  query text, campaign uuid default null, skip integer default 0, take integer default 8
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  filters jsonb := jsonb_strip_nulls(jsonb_build_object('search', nullif(btrim(query), ''), 'campaign', campaign));
begin
  perform private.require_sales();
  return coalesce((
    select jsonb_agg(private.sales_person_json(p) order by hit.place)
    from (
      select x.id, row_number() over (order by
        case when campaign is null then x.updated_at end desc,
        x.starred_at is null, x.starred_at desc,
        coalesce(x.imported_at, x.created_at) desc, x.import_row, x.created_at desc, x.id
      ) as place
      from public.app_sales_people x
      where private.sales_matches(x, filters)
      order by place
      offset greatest(skip, 0) limit least(greatest(take, 1), 100)
    ) hit
    join public.app_sales_people p on p.id = hit.id
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.app_sales_find(text, uuid, integer, integer) from public, anon, service_role;
grant execute on function public.app_sales_find(text, uuid, integer, integer) to authenticated;

create or replace function public.app_sales_campaign_list()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_sales();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', c.id, 'name', c.name, 'profileName', c.profile_name,
      'leads', coalesce(n.leads, 0),
      'contacted', coalesce(n.contacted, 0),
      'replied', coalesce(n.replied, 0),
      'reschedule', coalesce(n.reschedule, 0),
      'profiles', coalesce(f.profiles, '[]'::jsonb),
      'archived', c.archived_at is not null
    ) order by c.archived_at is not null, c.created_at desc)
    from public.app_sales_campaigns c
    left join lateral (
      select
        count(*) as leads,
        count(*) filter (where p.stage <> 'sourced') as contacted,
        count(*) filter (where p.stage = 'reschedule') as reschedule,
        count(*) filter (where p.stage in (
          'replied', 'meeting_booked', 'reschedule', 'meeting_done', 'proposal_sent', 'won'
        )) as replied
      from public.app_sales_people p
      where p.campaign_id = c.id and p.archived_at is null
    ) n on true
    left join lateral (
      select jsonb_agg(jsonb_build_object(
        'id', g.id, 'name', g.name, 'color', g.color, 'leads', g.leads
      ) order by g.leads desc, g.name) as profiles
      from (
        select x.id, x.name, x.color, count(*) as leads
        from public.app_sales_people p
        join public.app_sales_profiles x on x.id = p.profile_id
        where p.campaign_id = c.id and p.archived_at is null
        group by x.id, x.name, x.color
      ) g
    ) f on true
  ), '[]'::jsonb);
end;
$$;

-- Deleting a campaign keeps the leads someone worked on

create or replace function private.sales_worked(p public.app_sales_people)
returns boolean
language sql
stable
set search_path = ''
as $$
  select p.stage <> 'sourced' or p.starred_at is not null or p.temperature <> 'cold'
    or coalesce(p.notes -> 'content', '[]'::jsonb) <> '[]'::jsonb
    or exists (
      select 1 from public.app_sales_events e
      where e.person_id = p.id and e.kind <> 'added' and e.title <> 'Updated from CSV'
    );
$$;

create or replace function public.app_sales_delete_campaign(target uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.app_sales_campaigns;
  paths jsonb;
begin
  perform private.require_sales('setup');
  select * into c from public.app_sales_campaigns x where x.id = target for update;
  if c.id is null then
    raise exception 'This campaign is no longer here.' using errcode = 'P0001';
  end if;
  if c.archived_at is null then
    raise exception 'Archive the campaign first.' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.app_sales_meetings m
    join public.app_sales_people p on p.id = m.person_id
    where p.campaign_id = target and m.status = 'booked' and m.ends_at > now()
  ) then
    raise exception 'Someone in this campaign has a call booked. Cancel it first.' using errcode = 'P0001';
  end if;

  update public.app_sales_people p set archived_at = now(), kept = true, campaign_id = null
  where p.campaign_id = target and p.archived_at is null and private.sales_worked(p);

  select coalesce(jsonb_agg(f.storage_path), '[]'::jsonb) into paths
  from public.app_sales_files f
  join public.app_sales_people p on p.id = f.person_id
  where p.campaign_id = target and f.storage_path is not null;

  delete from public.app_sales_people where campaign_id = target;
  delete from public.app_sales_campaigns where id = target;
  return paths;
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
  started timestamptz;
  added_now integer;
  updated_now integer;
  given integer := jsonb_array_length(people);
begin
  perform private.require_sales('setup');
  if given > 1000 then raise exception 'Too many rows in one go.' using errcode = 'P0001'; end if;
  if not private.in_sales(lead_owner) then lead_owner := me; end if;

  insert into public.app_sales_imports (id, file_name, created_by)
  values (batch, left(file_name, 200), me)
  on conflict (id) do nothing;
  -- A big file comes in several parts, every part uses the time the first one started.
  select i.created_at into started from public.app_sales_imports i where i.id = batch;

  with given_rows as (
    select r, case when r ->> 'line' ~ '^[0-9]{1,7}$' and (r ->> 'line')::integer > 0
      then (r ->> 'line')::integer end as line
    from jsonb_array_elements(people) r
  ), rows as (
    select distinct on (private.linkedin_key(r ->> 'linkedinUrl')) r, line
    from given_rows
    where private.linkedin_key(r ->> 'linkedinUrl') is not null
      and coalesce(r ->> 'update', '') <> 'true'
      and not exists (
        select 1 from public.app_sales_people q
        where q.archived_at is null and q.linkedin_id = private.sales_linkedin_id(r ->> 'linkedinId')
      )
    order by private.linkedin_key(r ->> 'linkedinUrl'), line
  ), saved as (
    insert into public.app_sales_people as p (
      full_name, linkedin_url, company, role_kind, job_title, email, phone, location, background,
      company_linkedin_url, company_website, linkedin_id,
      profile_id, campaign_id, owner_id, import_id, created_by, imported_at, import_row
    )
    select
      left(btrim(r ->> 'fullName'), 160), r ->> 'linkedinUrl',
      left(coalesce(r ->> 'company', ''), 200), nullif(r ->> 'roleKind', ''),
      left(coalesce(r ->> 'jobTitle', ''), 200), nullif(r ->> 'email', ''),
      left(nullif(r ->> 'phone', ''), 40), left(coalesce(r ->> 'location', ''), 200),
      left(coalesce(r ->> 'background', ''), 8000),
      left(coalesce(r ->> 'companyLinkedinUrl', ''), 500), left(coalesce(r ->> 'companyWebsite', ''), 500),
      private.sales_linkedin_id(r ->> 'linkedinId'),
      nullif(defaults ->> 'profileId', '')::uuid, nullif(defaults ->> 'campaignId', '')::uuid,
      lead_owner, batch, me, started, line
    from rows
    on conflict (linkedin_key) do update
      set archived_at = null, stage = 'sourced', import_id = excluded.import_id,
        campaign_id = coalesce(excluded.campaign_id, p.campaign_id),
        profile_id = coalesce(excluded.profile_id, p.profile_id),
        linkedin_id = coalesce(excluded.linkedin_id, p.linkedin_id),
        imported_at = excluded.imported_at, import_row = excluded.import_row
      where p.archived_at is not null
    returning p.id
  ), logged as (
    insert into public.app_sales_events (person_id, kind, title, actor_id)
    select saved.id, 'added', 'Imported from CSV', me from saved
    returning 1
  )
  select count(*) into added_now from logged;

  with given_rows as (
    select r, case when r ->> 'line' ~ '^[0-9]{1,7}$' and (r ->> 'line')::integer > 0
      then (r ->> 'line')::integer end as line
    from jsonb_array_elements(people) r
  ), picked as (
    select distinct on (private.linkedin_key(r ->> 'linkedinUrl')) r, line
    from given_rows
    where private.linkedin_key(r ->> 'linkedinUrl') is not null
      and r ->> 'update' = 'true'
    order by private.linkedin_key(r ->> 'linkedinUrl'), line
  ), changed as (
    update public.app_sales_people p set
      full_name = coalesce(nullif(left(btrim(coalesce(r ->> 'fullName', '')), 160), ''), p.full_name),
      company = coalesce(nullif(left(btrim(coalesce(r ->> 'company', '')), 200), ''), p.company),
      role_kind = coalesce(nullif(r ->> 'roleKind', ''), p.role_kind),
      job_title = coalesce(nullif(left(btrim(coalesce(r ->> 'jobTitle', '')), 200), ''), p.job_title),
      email = coalesce(nullif(r ->> 'email', ''), p.email),
      phone = coalesce(left(nullif(r ->> 'phone', ''), 40), p.phone),
      location = coalesce(nullif(left(btrim(coalesce(r ->> 'location', '')), 200), ''), p.location),
      background = coalesce(nullif(left(coalesce(r ->> 'background', ''), 8000), ''), p.background),
      company_linkedin_url = coalesce(nullif(left(btrim(coalesce(r ->> 'companyLinkedinUrl', '')), 500), ''), p.company_linkedin_url),
      company_website = coalesce(nullif(left(btrim(coalesce(r ->> 'companyWebsite', '')), 500), ''), p.company_website),
      profile_id = coalesce(nullif(defaults ->> 'profileId', '')::uuid, p.profile_id),
      campaign_id = coalesce(nullif(defaults ->> 'campaignId', '')::uuid, p.campaign_id),
      linkedin_id = coalesce(p.linkedin_id, private.sales_linkedin_id(r ->> 'linkedinId')),
      imported_at = started,
      import_row = picked.line,
      updated_at = now()
    from picked
    where (p.linkedin_key = private.linkedin_key(picked.r ->> 'linkedinUrl')
        or p.linkedin_id = private.sales_linkedin_id(picked.r ->> 'linkedinId'))
      and p.archived_at is null
    returning p.id
  ), logged as (
    insert into public.app_sales_events (person_id, kind, title, actor_id)
    select changed.id, 'context', 'Updated from CSV', me from changed
    returning 1
  )
  select count(*) into updated_now from logged;

  update public.app_sales_imports i
  set added = i.added + added_now, skipped = i.skipped + given - added_now - updated_now
  where i.id = batch;
  return jsonb_build_object('added', added_now, 'updated', updated_now, 'skipped', given - added_now - updated_now);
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
      join public.app_sales_people p on p.id = m.person_id and p.archived_at is null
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

-- Notes, context and transcripts save with the number they were opened at, so an
-- old open tab cannot write over newer text.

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
      'notes', p.notes, 'notesRev', p.notes_rev, 'notesBy', private.sales_name(p.notes_by), 'notesAt', p.notes_at,
      'meetings', coalesce((
        select jsonb_agg(private.sales_meeting_json(m) order by m.starts_at desc)
        from public.app_sales_meetings m where m.person_id = p.id
      ), '[]'::jsonb),
      'steps', private.sales_steps_of(p.id),
      'files', private.sales_files_of(p.id)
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
      'notes', p.notes,
      'transcript', m.transcript, 'transcriptRev', m.transcript_rev,
      'transcriptBy', private.sales_name(m.transcript_by), 'transcriptAt', m.transcript_at,
      'steps', private.sales_steps_of(p.id, m.id),
      'files', private.sales_files_of(p.id)
    )
    from public.app_sales_meetings m
    join public.app_sales_people p on p.id = m.person_id
    where m.id = target and p.archived_at is null
  );
end;
$$;

create or replace function private.sales_newer(rev integer, by_id uuid, at timestamptz, doc jsonb)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object('rev', rev, 'newer', jsonb_build_object(
    'by', private.sales_name(by_id), 'mine', by_id is not distinct from (select auth.uid()), 'at', at, 'doc', doc
  ));
$$;

drop function if exists public.app_sales_save_notes(uuid, jsonb);

create or replace function public.app_sales_save_notes(target uuid, notes jsonb, seen integer default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.app_sales_people;
begin
  perform private.require_sales();
  if jsonb_typeof(app_sales_save_notes.notes) is distinct from 'object' then
    raise exception 'Those notes could not be saved.' using errcode = 'P0001';
  end if;
  select * into p from public.app_sales_people x where x.id = target and x.archived_at is null for update;
  if p.id is null then
    raise exception 'This person is no longer here.' using errcode = 'P0001';
  end if;
  if p.notes = app_sales_save_notes.notes then
    return jsonb_build_object('rev', p.notes_rev);
  end if;
  if seen <> p.notes_rev then
    return private.sales_newer(p.notes_rev, p.notes_by, p.notes_at, p.notes);
  end if;
  update public.app_sales_people x
  set notes = app_sales_save_notes.notes, notes_rev = x.notes_rev + 1, notes_by = (select auth.uid()), notes_at = now()
  where x.id = target returning * into p;
  return jsonb_build_object('rev', p.notes_rev);
end;
$$;

revoke all on function public.app_sales_save_notes(uuid, jsonb, integer) from public, anon, service_role;
grant execute on function public.app_sales_save_notes(uuid, jsonb, integer) to authenticated;

drop function if exists public.app_sales_save_brief(uuid, jsonb);

create or replace function public.app_sales_save_brief(target uuid, brief jsonb, seen integer default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.app_sales_meetings;
begin
  perform private.require_sales();
  if jsonb_typeof(app_sales_save_brief.brief) is distinct from 'object' then
    raise exception 'That context could not be saved.' using errcode = 'P0001';
  end if;
  select * into m from public.app_sales_meetings x where x.id = target for update;
  if m.id is null then
    raise exception 'This meeting was removed.' using errcode = 'P0001';
  end if;
  if m.brief = app_sales_save_brief.brief then
    return jsonb_build_object('rev', m.brief_rev);
  end if;
  if seen <> m.brief_rev then
    return private.sales_newer(m.brief_rev, m.brief_by, m.brief_at, m.brief);
  end if;
  update public.app_sales_meetings x
  set brief = app_sales_save_brief.brief, brief_rev = x.brief_rev + 1, brief_by = (select auth.uid()), brief_at = now()
  where x.id = target returning * into m;
  return jsonb_build_object('rev', m.brief_rev);
end;
$$;

revoke all on function public.app_sales_save_brief(uuid, jsonb, integer) from public, anon, service_role;
grant execute on function public.app_sales_save_brief(uuid, jsonb, integer) to authenticated;

drop function if exists public.app_sales_save_transcript(uuid, jsonb);

create or replace function public.app_sales_save_transcript(target uuid, transcript jsonb, seen integer default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.app_sales_meetings;
  filled boolean;
  finished boolean := false;
begin
  perform private.require_sales();
  if jsonb_typeof(app_sales_save_transcript.transcript) is distinct from 'object' then
    raise exception 'That transcript could not be saved.' using errcode = 'P0001';
  end if;
  if octet_length(app_sales_save_transcript.transcript::text) > 8000000 then
    raise exception 'The transcript is too long to save. Add it as a file instead.' using errcode = 'P0001';
  end if;
  select * into m from public.app_sales_meetings x where x.id = target and x.status <> 'cancelled' for update;
  if m.id is null then
    raise exception 'This meeting was cancelled.' using errcode = 'P0001';
  end if;
  if m.transcript <> app_sales_save_transcript.transcript then
    if seen <> m.transcript_rev then
      return private.sales_newer(m.transcript_rev, m.transcript_by, m.transcript_at, m.transcript)
        || '{"finished": false}'::jsonb;
    end if;
    update public.app_sales_meetings x
    set transcript = app_sales_save_transcript.transcript, transcript_rev = x.transcript_rev + 1,
      transcript_by = (select auth.uid()), transcript_at = now()
    where x.id = target returning * into m;
  end if;
  filled := jsonb_path_exists(m.transcript, '$.**.text ? (@ like_regex "\\S")')
    or jsonb_path_exists(m.transcript, '$.** ? (@.type == "attachment" || @.type == "image")');
  if filled and m.status = 'booked' and m.starts_at <= now() then
    finished := private.sales_finish(target);
  end if;
  return jsonb_build_object('rev', m.transcript_rev, 'finished', finished);
end;
$$;

revoke all on function public.app_sales_save_transcript(uuid, jsonb, integer) from public, anon, service_role;
grant execute on function public.app_sales_save_transcript(uuid, jsonb, integer) to authenticated;

revoke all on function
  private.sales_star(uuid, boolean, boolean),
  private.sales_has_meeting(uuid, boolean),
  private.sales_unlink(public.app_sales_meetings),
  private.sales_worked(public.app_sales_people),
  private.sales_newer(integer, uuid, timestamptz, jsonb),
  private.sales_missed()
from public;

-- Leads that already have a meeting get the star and stage they should have had.

update public.app_sales_people p
set starred_at = now(), star_changed_at = now()
where p.archived_at is null and p.starred_at is null and exists (
  select 1 from public.app_sales_meetings m where m.person_id = p.id and m.status <> 'cancelled'
);

update public.app_sales_people p
set stage = 'reschedule'
where p.archived_at is null and p.stage = 'meeting_booked'
  and exists (select 1 from public.app_sales_meetings m where m.person_id = p.id and m.status = 'no_show')
  and not exists (select 1 from public.app_sales_meetings m where m.person_id = p.id and m.status in ('booked', 'done'));
