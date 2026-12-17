-- Sales step 4, after the meeting: a transcript per meeting, action items with no
-- required date or owner, and one way to mark a meeting done that asks for nothing.

alter table public.app_sales_meetings
  add column if not exists transcript jsonb not null default '{"type":"doc","content":[]}'::jsonb;

update public.app_sales_meetings m
set transcript = jsonb_build_object('type', 'doc', 'content', (
  select coalesce(jsonb_agg(
    case when btrim(line) = '' then jsonb_build_object('type', 'paragraph')
    else jsonb_build_object('type', 'paragraph', 'content',
      jsonb_build_array(jsonb_build_object('type', 'text', 'text', line))) end
    order by n), '[]'::jsonb)
  from regexp_split_to_table(m.notes, E'\n') with ordinality as t(line, n)
))
where btrim(m.notes) <> '' and m.transcript = '{"type":"doc","content":[]}'::jsonb;

alter table public.app_sales_steps alter column due_on drop not null;
alter table public.app_sales_steps alter column side set default 'ours';

create or replace function private.sales_finish(target uuid)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  m public.app_sales_meetings;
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
  return true;
end;
$$;

create or replace function public.app_sales_finish_meeting(target uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.app_sales_meetings;
begin
  perform private.require_sales();
  select * into m from public.app_sales_meetings x where x.id = target for update;
  if m.id is null or m.status = 'cancelled' then
    raise exception 'This meeting was cancelled.' using errcode = 'P0001';
  end if;
  if m.starts_at > now() then
    raise exception 'The meeting has not started yet.' using errcode = 'P0001';
  end if;
  perform private.sales_finish(target);
end;
$$;

create or replace function public.app_sales_save_transcript(target uuid, transcript jsonb)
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
  update public.app_sales_meetings x set transcript = app_sales_save_transcript.transcript
  where x.id = target and x.status <> 'cancelled'
  returning * into m;
  if m.id is null then
    raise exception 'This meeting was cancelled.' using errcode = 'P0001';
  end if;
  filled := jsonb_path_exists(m.transcript, '$.**.text ? (@ like_regex "\\S")')
    or jsonb_path_exists(m.transcript, '$.** ? (@.type == "attachment" || @.type == "image")');
  if filled and m.status = 'booked' and m.starts_at <= now() then
    finished := private.sales_finish(target);
  end if;
  return jsonb_build_object('finished', finished);
end;
$$;

create or replace function public.app_sales_save_step(
  target uuid, person_id uuid, meeting_id uuid, title text, side text, owner_id uuid, due_on date
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  name text;
  old_owner uuid;
begin
  perform private.require_sales();
  if coalesce(btrim(title), '') = '' then
    raise exception 'Write the action item.' using errcode = 'P0001';
  end if;
  if side is null or side not in ('ours', 'theirs') then
    side := 'ours';
  end if;
  if side = 'theirs' then
    owner_id := null;
  elsif owner_id is null then
    owner_id := me;
  elsif not private.in_sales(owner_id) then
    raise exception 'Pick someone from the sales team.' using errcode = 'P0001';
  end if;

  select p.full_name into name from public.app_sales_people p
  where p.id = app_sales_save_step.person_id and p.archived_at is null;
  if name is null then
    raise exception 'This person is no longer here.' using errcode = 'P0001';
  end if;
  if meeting_id is not null and not exists (
    select 1 from public.app_sales_meetings m
    where m.id = app_sales_save_step.meeting_id and m.person_id = app_sales_save_step.person_id
  ) then
    meeting_id := null;
  end if;

  if target is null then
    insert into public.app_sales_steps (person_id, meeting_id, title, side, owner_id, due_on, created_by)
    values (person_id, meeting_id, left(btrim(title), 300), side, owner_id, due_on, me);
    perform private.sales_log(person_id, 'step', left('Action item added: ' || btrim(title), 300), null, meeting_id);
  else
    select s.owner_id into old_owner from public.app_sales_steps s where s.id = target;
    update public.app_sales_steps s
    set title = left(btrim(app_sales_save_step.title), 300), side = app_sales_save_step.side,
        owner_id = app_sales_save_step.owner_id, due_on = app_sales_save_step.due_on
    where s.id = target and s.person_id = app_sales_save_step.person_id and s.archived_at is null;
  end if;

  if owner_id is not null and owner_id is distinct from old_owner and owner_id is distinct from me then
    perform private.sales_tell(array[owner_id], 'sales_step', left(btrim(title), 300),
      coalesce(nullif(name, ''), 'A lead') || coalesce(', due ' || to_char(due_on, 'DD Mon'), ''),
      '/sales/people/' || person_id);
  end if;
end;
$$;

create or replace function public.app_sales_tick_step(target uuid, done boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.app_sales_steps;
begin
  perform private.require_sales();
  update public.app_sales_steps x
  set done_at = case when done then now() end, done_by = case when done then (select auth.uid()) end
  where x.id = target and x.archived_at is null and (x.done_at is null) = done
  returning * into s;
  if s.id is not null then
    perform private.sales_log(s.person_id, 'step',
      left(case when done then 'Done: ' else 'Opened again: ' end || s.title, 300), null, s.meeting_id);
  end if;
end;
$$;

create or replace function public.app_sales_remove_step(target uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.app_sales_steps;
begin
  perform private.require_sales();
  update public.app_sales_steps x set archived_at = now()
  where x.id = target and x.archived_at is null
  returning * into s;
  if s.id is not null then
    perform private.sales_log(s.person_id, 'step', left('Action item removed: ' || s.title, 300), null, s.meeting_id);
  end if;
end;
$$;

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

  if private.sales_rank(to_stage) >= 7 then
    perform private.sales_finish(x.id) from public.app_sales_meetings x
    where x.person_id = target and x.status = 'booked' and x.starts_at <= now();
  end if;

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
        and (not only_mine or s.owner_id = me or (s.side = 'theirs' and p.owner_id = me))
    ), '[]'::jsonb),
    'messages', coalesce((
      select jsonb_agg(private.sales_card(p) order by p.next_message_on, p.full_name)
      from (
        select * from public.app_sales_people p
        where p.archived_at is null and p.next_message_on <= today
          and (not only_mine or p.owner_id = me)
        order by p.next_message_on, p.full_name limit 100
      ) p
    ), '[]'::jsonb),
    'messagesTotal', (
      select count(*) from public.app_sales_people p
      where p.archived_at is null and p.next_message_on <= today
        and (not only_mine or p.owner_id = me)
    )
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
      'transcript', m.transcript,
      'steps', private.sales_steps_of(p.id, m.id),
      'files', private.sales_files_of(p.id)
    )
    from public.app_sales_meetings m
    join public.app_sales_people p on p.id = m.person_id
    where m.id = target and p.archived_at is null
  );
end;
$$;

revoke all on function private.sales_finish(uuid) from public;

revoke all on function public.app_sales_finish_meeting(uuid) from public, anon, service_role;
grant execute on function public.app_sales_finish_meeting(uuid) to authenticated;

revoke all on function public.app_sales_save_transcript(uuid, jsonb) from public, anon, service_role;
grant execute on function public.app_sales_save_transcript(uuid, jsonb) to authenticated;
