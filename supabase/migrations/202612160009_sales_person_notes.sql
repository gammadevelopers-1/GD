-- Sales: one rich notes document on each lead in place of the two small boxes
-- and the timeline, meeting context in the same rich format, and the stage
-- called Meeting in the words the database writes.

alter table public.app_sales_people
  add column if not exists notes jsonb not null default '{"type":"doc","content":[]}'::jsonb;

alter table public.app_sales_people
  drop constraint if exists app_sales_people_notes_check;
alter table public.app_sales_people
  add constraint app_sales_people_notes_check
  check (jsonb_typeof(notes) = 'object' and pg_column_size(notes) <= 400000);

alter table public.app_sales_meetings
  drop constraint if exists app_sales_meetings_brief_check;
alter table public.app_sales_meetings
  add constraint app_sales_meetings_brief_check
  check (jsonb_typeof(brief) in ('array', 'object') and pg_column_size(brief) <= 400000);

create or replace function public.app_sales_save_notes(target uuid, notes jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_sales();
  if jsonb_typeof(app_sales_save_notes.notes) is distinct from 'object' then
    raise exception 'Those notes could not be saved.' using errcode = 'P0001';
  end if;
  update public.app_sales_people x set notes = app_sales_save_notes.notes, updated_at = now()
  where x.id = target and x.archived_at is null;
  if not found then
    raise exception 'This person is no longer here.' using errcode = 'P0001';
  end if;
end;
$$;

revoke all on function public.app_sales_save_notes(uuid, jsonb) from public, anon, service_role;
grant execute on function public.app_sales_save_notes(uuid, jsonb) to authenticated;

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
  if jsonb_typeof(app_sales_save_brief.brief) is distinct from 'object' then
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

  if private.sales_rank(p.stage) < 6 then
    update public.app_sales_people set stage = 'meeting_booked' where id = p.id;
  end if;

  perform private.sales_log(p.id, 'meeting', 'Meeting booked for ' || private.sales_day(slot_start), null, m.id);
  perform private.sales_tell(array[m.host_id], 'sales_meeting', 'Meeting booked with ' || coalesce(nullif(p.full_name, ''), 'a lead'),
    private.sales_day(slot_start), '/sales/meetings/' || m.id);
  return private.sales_meeting_json(m);
end;
$$;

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
      'notes', p.notes,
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
      'steps', private.sales_steps_of(p.id, m.id),
      'files', private.sales_files_of(p.id)
    )
    from public.app_sales_meetings m
    join public.app_sales_people p on p.id = m.person_id
    where m.id = target and p.archived_at is null
  );
end;
$$;

create or replace function public.app_sales_notes(target uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_sales();
  return (
    select jsonb_build_object('notes', p.notes, 'files', private.sales_files_of(p.id))
    from public.app_sales_people p where p.id = target and p.archived_at is null
  );
end;
$$;

revoke all on function public.app_sales_notes(uuid) from public, anon, service_role;
grant execute on function public.app_sales_notes(uuid) to authenticated;

create or replace function private.sales_stage_label(stage text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case stage when 'meeting_booked' then 'Meeting'
    else upper(left(stage, 1)) || replace(substr(stage, 2), '_', ' ') end;
$$;

create or replace function private.sales_file_json(f public.app_sales_files)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', f.id, 'meetingId', f.meeting_id, 'direction', f.direction, 'name', f.name,
    'url', f.url, 'path', f.storage_path, 'sizeBytes', f.size_bytes, 'mimeType', f.mime_type,
    'addedBy', private.sales_name(f.added_by), 'createdAt', f.created_at
  );
$$;
