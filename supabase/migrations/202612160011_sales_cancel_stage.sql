-- Sales: a cancelled meeting puts the lead back to the stage they had before it was booked.

alter table public.app_sales_meetings add column if not exists stage_before text;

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
  perform private.sales_tell(array[m.host_id, m.booked_by], 'sales_meeting',
    case new_status when 'no_show' then name || ' did not show up' else 'Meeting with ' || name || ' cancelled' end,
    private.sales_day(m.starts_at), '/sales/people/' || m.person_id);
  return m;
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
  perform private.sales_tell(array[m.host_id], 'sales_meeting', 'Meeting booked with ' || coalesce(nullif(p.full_name, ''), 'a lead'),
    private.sales_day(slot_start), '/sales/meetings/' || m.id);
  return private.sales_meeting_json(m);
end;
$$;
