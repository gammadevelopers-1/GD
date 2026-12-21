-- Sales: a meeting booked straight in Google Calendar can be linked to a lead.
-- The Google event is left as it is. A linked meeting keeps Google's own event id.

create unique index if not exists app_sales_meetings_event_idx
  on public.app_sales_meetings (google_event_id)
  where google_event_id is not null and status <> 'cancelled';

create or replace function private.sales_linked(m public.app_sales_meetings)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select m.google_event_id is not null and m.google_event_id <> replace(m.id::text, '-', '');
$$;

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
    'googleEventId', m.google_event_id, 'linked', private.sales_linked(m),
    'syncState', m.sync_state, 'syncError', m.sync_error,
    'shareToken', m.share_token,
    'name', p.full_name, 'company', p.company, 'temperature', p.temperature,
    'timezone', p.timezone, 'email', p.email
  )
  from public.app_sales_people p where p.id = m.person_id;
$$;

-- Google event ids already linked, so the picker can leave them out.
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
    select jsonb_agg(m.google_event_id)
    from public.app_sales_meetings m
    where m.google_event_id = any(coalesce(ids, '{}')) and m.status <> 'cancelled'
  ), '[]'::jsonb);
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
  from public.app_sales_meetings y join public.app_sales_people x on x.id = y.person_id
  where y.google_event_id = event_id and y.status <> 'cancelled'
  limit 1;
  if taken is not null then
    raise exception 'That event is already linked to %.', taken using errcode = 'P0001';
  end if;
  if slot_end > now() and private.sales_upcoming(p.id) then
    raise exception '% already has a meeting booked.', coalesce(nullif(p.full_name, ''), 'This lead') using errcode = 'P0001';
  end if;

  insert into public.app_sales_meetings (
    person_id, starts_at, ends_at, host_id, booked_by, context, brief,
    google_event_id, google_link, meet_url, sync_state,
    confirmed_start, notes_reminded_at, stage_before
  )
  select p.id, slot_start, slot_end, s.host_id, (select auth.uid()), private.sales_context(p),
    '{"type":"doc","content":[]}'::jsonb,
    event_id, left(payload ->> 'link', 2000), left(payload ->> 'meetUrl', 2000), 'synced',
    -- No "meeting confirmed" email for a meeting the team already has.
    slot_start,
    case when slot_end <= now() then now() end,
    p.stage
  from public.app_sales_settings s where s.id
  returning * into m;

  if private.sales_rank(p.stage) < 6 then
    update public.app_sales_people set stage = 'meeting_booked' where id = p.id;
  end if;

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

  delete from public.app_sales_meetings where id = m.id;
  if not private.sales_upcoming(m.person_id) and coalesce(m.stage_before, 'meeting_booked') <> 'meeting_booked' then
    update public.app_sales_people p set stage = m.stage_before
    where p.id = m.person_id and p.stage = 'meeting_booked'
    returning p.stage into back;
  end if;

  perform private.sales_log(m.person_id, 'meeting', 'Google Calendar event unlinked, ' || private.sales_day(m.starts_at), null, null);
  if back is not null then
    perform private.sales_log(m.person_id, 'stage', 'Back to ' || private.sales_stage_label(back), null, null);
  end if;
  return m.person_id;
end;
$$;

revoke all on function private.sales_linked(public.app_sales_meetings) from public;
revoke all on function public.app_sales_linked_events(text[]) from public, anon, service_role;
grant execute on function public.app_sales_linked_events(text[]) to authenticated;
revoke all on function public.app_sales_link_event(uuid, jsonb) from public, anon, service_role;
grant execute on function public.app_sales_link_event(uuid, jsonb) to authenticated;
revoke all on function public.app_sales_unlink_event(uuid) from public, anon, service_role;
grant execute on function public.app_sales_unlink_event(uuid) to authenticated;
