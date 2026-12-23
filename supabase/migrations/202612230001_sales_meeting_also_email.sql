-- Sales: whoever books a meeting can pick teammates who also get its emails.

alter table public.app_sales_meetings
  add column if not exists also_ids uuid[] not null default '{}';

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
    'timezone', p.timezone, 'email', p.email,
    'alsoTold', coalesce((
      select jsonb_agg(private.sales_name(a) order by private.sales_name(a)) from unnest(m.also_ids) a
    ), '[]'::jsonb)
  )
  from public.app_sales_people p where p.id = m.person_id;
$$;

create or replace function private.sales_meeting_people(m public.app_sales_meetings)
returns uuid[]
language sql
stable
set search_path = ''
as $$
  select array[m.host_id, m.booked_by, (select p.owner_id from public.app_sales_people p where p.id = m.person_id)] || m.also_ids;
$$;

drop function if exists public.app_sales_book(uuid, jsonb, timestamptz, timestamptz, jsonb);

create or replace function public.app_sales_book(
  target uuid,
  person jsonb,
  slot_start timestamptz,
  slot_end timestamptz,
  brief jsonb default '[]'::jsonb,
  also uuid[] default '{}'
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

  insert into public.app_sales_meetings (person_id, starts_at, ends_at, host_id, booked_by, context, brief, also_ids)
  select p.id, slot_start, slot_end, s.host_id, (select auth.uid()), private.sales_context(p),
    case when jsonb_typeof(app_sales_book.brief) = 'object' then app_sales_book.brief else '{"type":"doc","content":[]}'::jsonb end,
    array(select distinct a from unnest(also) a where private.in_sales(a))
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

revoke all on function public.app_sales_book(uuid, jsonb, timestamptz, timestamptz, jsonb, uuid[]) from public, anon, service_role;
grant execute on function public.app_sales_book(uuid, jsonb, timestamptz, timestamptz, jsonb, uuid[]) to authenticated;

-- The usual list, plus the people picked for this meeting.
drop function if exists public.app_sales_meeting_inboxes();

create or replace function public.app_sales_meeting_inboxes(target uuid default null)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with usual as (
    select coalesce(
      nullif(s.notify_emails, '{}'),
      (select array[g.account_email] from public.app_sales_google g where g.id),
      (select array[coalesce(p.email, u.email)::text]
       from public.app_profiles p join auth.users u on u.id = p.id
       where p.id = s.host_id and p.is_active and p.archived_at is null),
      '{}'::text[]
    ) as emails
    from public.app_sales_settings s
    where s.id
  ),
  picked as (
    select lower(coalesce(p.email, u.email)::text) as email
    from public.app_sales_meetings m
    join public.app_profiles p on p.id = any(m.also_ids)
    join auth.users u on u.id = p.id
    where m.id = target and private.in_sales(p.id)
  )
  select to_jsonb(usual.emails || array(
    select distinct k.email from picked k
    where k.email is not null
      and k.email not in (select lower(e) from unnest(usual.emails) e)
    order by k.email
  ))
  from usual;
$$;

revoke all on function public.app_sales_meeting_inboxes(uuid) from public, anon, authenticated;
grant execute on function public.app_sales_meeting_inboxes(uuid) to service_role;
