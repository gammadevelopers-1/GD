-- Sales: one rich text box of context on each meeting, written when it is booked,
-- a meeting can be any length, and a lead can move to Meeting before it is booked
-- so the Book meeting button shows on it.

alter table public.app_sales_meetings
  add column if not exists brief jsonb not null default '[]'::jsonb;

alter table public.app_sales_meetings
  drop constraint if exists app_sales_meetings_brief_check;
alter table public.app_sales_meetings
  add constraint app_sales_meetings_brief_check
  check (jsonb_typeof(brief) = 'array' and pg_column_size(brief) <= 200000);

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
    'context', m.context, 'brief', m.brief, 'notes', m.notes, 'outcome', m.outcome,
    'savedAt', m.saved_at, 'savedBy', private.sales_name(m.saved_by),
    'cancelReason', m.cancel_reason,
    'meetUrl', m.meet_url, 'googleLink', m.google_link,
    'syncState', m.sync_state, 'syncError', m.sync_error,
    'name', p.full_name, 'company', p.company, 'temperature', p.temperature,
    'timezone', p.timezone, 'email', p.email
  )
  from public.app_sales_people p where p.id = m.person_id;
$$;

drop function if exists public.app_sales_book(uuid, jsonb, timestamptz, timestamptz);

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
    case when jsonb_typeof(app_sales_book.brief) = 'array' then app_sales_book.brief else '[]'::jsonb end
  from public.app_sales_settings s where s.id
  returning * into m;

  if private.sales_rank(p.stage) < 6 then
    update public.app_sales_people set stage = 'meeting_booked' where id = p.id;
  end if;

  perform private.sales_log(p.id, 'meeting', 'Meeting booked for ' || private.sales_day(slot_start), null, m.id);
  perform private.sales_tell(array[m.host_id], 'sales_meeting', 'Meeting booked with ' || coalesce(nullif(p.full_name, ''), 'a lead'),
    private.sales_day(slot_start), '/sales/meetings/' || m.id);
  return private.sales_meeting_json(m);
end;
$$;

revoke all on function public.app_sales_book(uuid, jsonb, timestamptz, timestamptz, jsonb) from public, anon, service_role;
grant execute on function public.app_sales_book(uuid, jsonb, timestamptz, timestamptz, jsonb) to authenticated;

create or replace function public.app_sales_save_brief(target uuid, brief jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.app_sales_meetings;
begin
  perform private.require_sales();
  if jsonb_typeof(app_sales_save_brief.brief) is distinct from 'array' then
    raise exception 'That context could not be saved.' using errcode = 'P0001';
  end if;
  update public.app_sales_meetings x set brief = app_sales_save_brief.brief
  where x.id = target
  returning * into m;
  if m.id is null then
    raise exception 'This meeting was removed.' using errcode = 'P0001';
  end if;
  return private.sales_meeting_json(m);
end;
$$;

revoke all on function public.app_sales_save_brief(uuid, jsonb) from public, anon, service_role;
grant execute on function public.app_sales_save_brief(uuid, jsonb) to authenticated;

create or replace function private.sales_move(target uuid, to_stage text, fields jsonb)
returns void
language plpgsql
set search_path = ''
as $$
declare
  p public.app_sales_people;
  today date := private.sales_today();
  given date := nullif(fields ->> 'date', '')::date;
begin
  select * into p from public.app_sales_people x where x.id = target and x.archived_at is null for update;
  if p.id is null then
    raise exception 'This person is no longer here.' using errcode = 'P0001';
  end if;
  if private.sales_rank(to_stage) = 0 and to_stage not in ('lost', 'nurture', 'dormant') then
    raise exception 'That stage does not exist.' using errcode = 'P0001';
  end if;
  if to_stage <> 'nurture' and given > today then
    raise exception 'Pick today or an earlier date.' using errcode = 'P0001';
  end if;

  if to_stage <> 'meeting_booked' and private.sales_rank(to_stage) < 7 and private.sales_upcoming(target) then
    raise exception 'A meeting is booked. Cancel it first.' using errcode = 'P0001';
  end if;

  if to_stage = 'request_sent' then
    p.request_sent_on := coalesce(given, p.request_sent_on, today);

  elsif to_stage = 'connected' then
    p.connected_on := coalesce(given, p.connected_on, today);

  elsif to_stage = 'messaged' then
    p.message_number := least(50, greatest(1, coalesce(nullif(fields ->> 'messageNumber', '')::integer, p.message_number)));
    p.last_message_on := coalesce(given, p.last_message_on, today);
    p.next_message_on := private.sales_next_message(p.last_message_on, p.message_number);

  elsif to_stage = 'replied' then
    p.reply_summary := left(coalesce(nullif(btrim(fields ->> 'replySummary'), ''), p.reply_summary, ''), 8000);
    p.replied_on := coalesce(p.replied_on, today);

  elsif to_stage in ('meeting_done', 'proposal_sent', 'won') then
    if to_stage = 'proposal_sent' then
      p.proposal_url := coalesce(nullif(btrim(fields ->> 'proposalUrl'), ''), p.proposal_url);
      p.proposal_sent_on := coalesce(p.proposal_sent_on, today);
    elsif to_stage = 'won' then
      p.won_service := coalesce(nullif(btrim(fields ->> 'service'), ''), p.won_service);
      p.won_value := coalesce(nullif(fields ->> 'value', '')::numeric, p.won_value);
      p.won_currency := coalesce(nullif(fields ->> 'currency', ''), p.won_currency, 'USD');
      p.won_on := coalesce(given, p.won_on, today);
    end if;

  elsif to_stage = 'lost' then
    p.lost_reason := left(nullif(btrim(fields ->> 'reason'), ''), 1000);
    p.lost_on := today;

  elsif to_stage = 'nurture' then
    p.revisit_on := given;
    if given <= today then raise exception 'Pick a revisit date after today.' using errcode = 'P0001'; end if;
  end if;

  update public.app_sales_people x
  set stage = to_stage,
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
    raise exception 'This meeting can no longer be changed.' using errcode = 'P0001';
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
  select coalesce(nullif(p.full_name, ''), 'a lead') into name from public.app_sales_people p where p.id = m.person_id;
  perform private.sales_log(m.person_id, 'meeting',
    'Meeting moved to ' || private.sales_day(slot_start) || case when by_google then ' in Google Calendar' else '' end, reason, m.id);
  perform private.sales_tell(array[m.host_id, m.booked_by], 'sales_meeting', 'Meeting with ' || name || ' moved',
    private.sales_day(slot_start), '/sales/meetings/' || m.id);
  return m;
end;
$$;

-- The lead stays at Meeting, so Book meeting shows on it again.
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
  select coalesce(nullif(p.full_name, ''), 'A lead') into name from public.app_sales_people p where p.id = m.person_id;
  perform private.sales_log(m.person_id, 'meeting', title, reason, m.id);
  perform private.sales_tell(array[m.host_id, m.booked_by], 'sales_meeting',
    case new_status when 'no_show' then name || ' did not show up' else 'Meeting with ' || name || ' cancelled' end,
    private.sales_day(m.starts_at), '/sales/people/' || m.person_id);
  return m;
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
  return private.sales_meeting_json(private.sales_drop(target, 'cancelled', 'Meeting cancelled', reason));
end;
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
