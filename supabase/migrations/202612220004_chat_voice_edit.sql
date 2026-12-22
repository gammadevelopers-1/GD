-- Voice messages and editing in team chat and task chat (22 Dec 2026).

alter table public.app_team_messages add column edited_at timestamptz;
alter table public.app_work_task_messages add column edited_at timestamptz;

-- Who deleted a message, so the chat can say it.
alter table public.app_team_messages
  add column deleted_by uuid references public.app_profiles (id) on delete set null,
  add column deleted_by_name text;
alter table public.app_work_task_messages
  add column deleted_by uuid references public.app_profiles (id) on delete set null,
  add column deleted_by_name text;

-- How long a recording is, and up to 48 bar heights (0 to 100) to draw it.
create or replace function private.chat_voice(item jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  bars jsonb;
begin
  if coalesce(item ->> 'type', '') not like 'audio/%'
    or jsonb_typeof(item -> 'wave') is distinct from 'array'
    or jsonb_typeof(item -> 'duration') is distinct from 'number' then
    return '{}';
  end if;
  select jsonb_agg(least(100, greatest(0, round(value::numeric)))) into bars
  from (select value from jsonb_array_elements_text(item -> 'wave') limit 48) w;
  if bars is null then
    return '{}';
  end if;
  return jsonb_build_object(
    'wave', bars,
    'duration', least(3600, greatest(0, round((item ->> 'duration')::numeric, 1)))
  );
end;
$$;
revoke all on function private.chat_voice(jsonb) from public, anon, authenticated;

create or replace function private.app_work_message_stamp()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  folder text := 'team/';
  item jsonb;
  clean jsonb := '[]';
begin
  new.author_id := auth.uid();
  new.author_name := coalesce(private.actor_name(), '');
  new.created_at := now();
  new.changed_at := now();
  new.deleted_at := null;
  new.deleted_by := null;
  new.deleted_by_name := null;
  new.edited_at := null;
  new.reactions := '[]';

  if tg_table_name = 'app_work_task_messages' then
    folder := 'task/' || new.task_id || '/';
    if new.reply_to is not null and not exists (
      select 1 from public.app_work_task_messages m
      where m.id = new.reply_to and m.task_id = new.task_id
    ) then
      raise exception 'That message was not msg.' using errcode = 'P0001';
    end if;
  end if;
  folder := folder || auth.uid() || '/';

  if jsonb_typeof(new.files) is distinct from 'array' then
    raise exception 'Those files are not right.' using errcode = 'P0001';
  end if;
  if jsonb_array_length(new.files) > 10 then
    raise exception 'Send up to 10 files at a time.' using errcode = 'P0001';
  end if;
  for item in select value from jsonb_array_elements(new.files) loop
    if starts_with(item ->> 'path', folder) is not true or not exists (
      select 1 from storage.objects o
      where o.bucket_id = 'app-chat-files' and o.name = item ->> 'path'
    ) then
      raise exception 'A file did not upload.' using errcode = 'P0001';
    end if;
    clean := clean || jsonb_build_array(jsonb_build_object(
      'path', item ->> 'path',
      'name', left(coalesce(nullif(item ->> 'name', ''), 'File'), 200),
      'type', left(coalesce(item ->> 'type', ''), 120),
      'size', (item ->> 'size')::bigint,
      'width', (item ->> 'width')::int,
      'height', (item ->> 'height')::int
    ) || private.chat_voice(item));
  end loop;
  new.files := clean;
  return new;
end;
$$;

create or replace function private.chat_preview(body text, files jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when btrim(body) <> '' then body
    when jsonb_array_length(files) > 1 then '📎 ' || jsonb_array_length(files) || ' files'
    when files -> 0 ? 'wave' then '🎤 Voice message'
    when files -> 0 ->> 'type' like 'image/%' then '📷 Photo'
    when files -> 0 ->> 'type' like 'video/%' then '🎥 Video'
    when files -> 0 ->> 'type' like 'audio/%' then '🎵 Audio'
    else '📄 ' || coalesce(files -> 0 ->> 'name', 'File')
  end
$$;

-- Only the sender can edit, and only the text.
create or replace function public.app_chat_edit(room text, message uuid, new_body text)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  words text := btrim(coalesce(new_body, ''));
  done timestamptz;
begin
  if length(words) > 4000 then
    raise exception 'That message is too long.' using errcode = 'P0001';
  end if;

  if room = 'team' then
    update public.app_team_messages m
    set body = words, edited_at = now(), changed_at = clock_timestamp()
    where m.id = message and m.deleted_at is null and m.author_id = auth.uid()
      and (select private.current_app_role()) is not null
      and (words <> '' or m.files <> '[]'::jsonb)
    returning m.edited_at into done;
  else
    update public.app_work_task_messages m
    set body = words, edited_at = now(), changed_at = clock_timestamp()
    where m.id = message and m.deleted_at is null and m.author_id = auth.uid()
      and private.on_work_task(m.task_id)
      and (words <> '' or m.files <> '[]'::jsonb)
    returning m.edited_at into done;
  end if;
  if done is null then
    raise exception 'That message can not be edited.' using errcode = 'P0001';
  end if;
  return done;
end;
$$;

revoke all on function public.app_chat_edit(text, uuid, text) from public, anon;
grant execute on function public.app_chat_edit(text, uuid, text) to authenticated;

create or replace function public.app_chat_delete(room text, message uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  msg record;
begin
  if room = 'team' then
    select m.files, m.author_id, m.created_at into msg
    from public.app_team_messages m
    where m.id = message and m.deleted_at is null
      and (select private.current_app_role()) is not null
    for update;
  else
    select m.files, m.author_id, m.created_at into msg
    from public.app_work_task_messages m
    where m.id = message and m.deleted_at is null and private.on_work_task(m.task_id)
    for update;
  end if;
  if msg.created_at is null then
    raise exception 'That message was not msg.' using errcode = 'P0001';
  end if;
  if msg.author_id is distinct from auth.uid()
    and not coalesce((select private.is_owner()), false) then
    raise exception 'You can only delete your own messages.' using errcode = '42501';
  end if;

  if room = 'team' then
    update public.app_team_messages m
    set body = '', files = '[]', reactions = '[]',
        deleted_at = now(), deleted_by = auth.uid(),
        deleted_by_name = coalesce(private.actor_name(), ''), changed_at = clock_timestamp()
    where m.id = message;
  else
    update public.app_work_task_messages m
    set body = '', files = '[]', reactions = '[]',
        deleted_at = now(), deleted_by = auth.uid(),
        deleted_by_name = coalesce(private.actor_name(), ''), changed_at = clock_timestamp()
    where m.id = message;
  end if;

  -- The alert was made in the same moment as the message.
  delete from public.app_notifications n
  where n.kind = case when room = 'team' then 'team_chat' else 'task_chat' end
    and n.created_at = msg.created_at
    and n.actor_id is not distinct from msg.author_id;
  return msg.files;
end;
$$;
