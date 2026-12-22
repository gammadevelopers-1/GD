-- Files, replies, reactions and delete in team chat and task chat (22 Dec 2026).

alter table public.app_team_messages
  add column files jsonb not null default '[]',
  add column reactions jsonb not null default '[]',
  add column reply_to uuid references public.app_team_messages (id) on delete set null,
  add column deleted_at timestamptz,
  add column changed_at timestamptz not null default now(),
  drop constraint app_team_messages_body_check,
  add constraint app_team_messages_body_check check (
    length(body) <= 4000
    and (deleted_at is not null or length(btrim(body)) > 0 or files <> '[]'::jsonb)
  );
update public.app_team_messages set changed_at = created_at where changed_at <> created_at;
create index app_team_messages_changed_idx on public.app_team_messages (changed_at);
create index app_team_messages_reply_idx on public.app_team_messages (reply_to);

alter table public.app_work_task_messages
  add column files jsonb not null default '[]',
  add column reactions jsonb not null default '[]',
  add column reply_to uuid references public.app_work_task_messages (id) on delete set null,
  add column deleted_at timestamptz,
  add column changed_at timestamptz not null default now(),
  drop constraint app_work_task_messages_body_check,
  add constraint app_work_task_messages_body_check check (
    length(body) <= 4000
    and (deleted_at is not null or length(btrim(body)) > 0 or files <> '[]'::jsonb)
  );
update public.app_work_task_messages set changed_at = created_at where changed_at <> created_at;
create index app_work_task_messages_changed_idx on public.app_work_task_messages (task_id, changed_at);
create index app_work_task_messages_reply_idx on public.app_work_task_messages (reply_to);

-- Files --------------------------------------------------------------------------
-- team/<account>/<file> and task/<task>/<account>/<file>

insert into storage.buckets (id, name, public, file_size_limit)
values ('app-chat-files', 'app-chat-files', false, 52428800)
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit;

create or replace function private.in_chat_folder(file text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  parts text[] := string_to_array(file, '/');
begin
  if parts[1] = 'team' then
    return (select private.current_app_role()) is not null;
  elsif parts[1] = 'task' and parts[2] ~ '^[0-9a-f-]{36}$' then
    return coalesce(private.on_work_task(parts[2]::uuid), false);
  end if;
  return false;
end;
$$;

revoke all on function private.in_chat_folder(text) from public, anon;
grant execute on function private.in_chat_folder(text) to authenticated;

create policy "chat_files_select" on storage.objects for select to authenticated
  using (bucket_id = 'app-chat-files' and private.in_chat_folder(name));

create policy "chat_files_insert" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'app-chat-files'
    and private.in_chat_folder(name)
    and (string_to_array(name, '/'))[case when name like 'team/%' then 2 else 3 end]
      = (select auth.uid())::text
  );

-- The server sets the sender and time, and checks the files and the reply.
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
    ));
  end loop;
  new.files := clean;
  return new;
end;
$$;

-- Alerts -------------------------------------------------------------------------

create or replace function private.chat_preview(body text, files jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when btrim(body) <> '' then body
    when jsonb_array_length(files) > 1 then '📎 ' || jsonb_array_length(files) || ' files'
    when files -> 0 ->> 'type' like 'image/%' then '📷 Photo'
    when files -> 0 ->> 'type' like 'video/%' then '🎥 Video'
    when files -> 0 ->> 'type' like 'audio/%' then '🎵 Audio'
    else '📄 ' || coalesce(files -> 0 ->> 'name', 'File')
  end
$$;
revoke all on function private.chat_preview(text, jsonb) from public, anon, authenticated;

create or replace function private.app_team_message_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  recipients uuid[];
begin
  select array_agg(p.id) into recipients
  from public.app_profiles p
  where p.is_active and p.archived_at is null;

  perform private.deliver_notification(
    recipients,
    'team_chat',
    'Team chat',
    left(coalesce(nullif(new.author_name, ''), 'Someone') || ': '
      || private.chat_preview(new.body, new.files), 600),
    '/chat'
  );
  return null;
end;
$$;

create or replace function private.app_work_message_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  task_row record;
  recipients uuid[];
begin
  select t.number, t.title, t.person_id, t.manager_id
  into task_row
  from public.app_work_tasks t
  where t.id = new.task_id;

  select coalesce(array_agg(distinct p.profile_id), array[]::uuid[])
  into recipients
  from public.app_work_people p
  where p.profile_id is not null
    and (
      p.id = task_row.person_id
      or p.id = task_row.manager_id
      or exists (
        select 1 from public.app_work_task_people x
        where x.task_id = new.task_id and x.person_id = p.id
      )
    );

  perform private.deliver_notification(
    recipients,
    'task_chat',
    left('T-' || task_row.number || ' ' || task_row.title, 160),
    left(coalesce(nullif(new.author_name, ''), 'Someone') || ': '
      || private.chat_preview(new.body, new.files), 600),
    '/tasks/' || task_row.number
  );
  return null;
end;
$$;

-- React and delete ---------------------------------------------------------------

-- One reaction per person. The same emoji again takes it back.
create or replace function public.app_chat_react(room text, message uuid, emoji text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  list jsonb;
  mine text;
begin
  if emoji is null or length(emoji) not between 1 and 24 or emoji ~ '[A-Za-z[:space:]<>&]' then
    raise exception 'Pick an emoji.' using errcode = 'P0001';
  end if;

  if room = 'team' then
    select m.reactions into list from public.app_team_messages m
    where m.id = message and m.deleted_at is null
      and (select private.current_app_role()) is not null
    for update;
  else
    select m.reactions into list from public.app_work_task_messages m
    where m.id = message and m.deleted_at is null and private.on_work_task(m.task_id)
    for update;
  end if;
  if list is null then
    raise exception 'That message was not msg.' using errcode = 'P0001';
  end if;

  select r ->> 'emoji' into mine from jsonb_array_elements(list) r where r ->> 'id' = me::text;
  select coalesce(jsonb_agg(r order by n), '[]') into list
  from jsonb_array_elements(list) with ordinality as e(r, n)
  where r ->> 'id' <> me::text;
  if mine is distinct from emoji then
    list := list || jsonb_build_array(
      jsonb_build_object('id', me, 'name', private.actor_name(), 'emoji', emoji)
    );
  end if;

  if room = 'team' then
    update public.app_team_messages m
    set reactions = list, changed_at = clock_timestamp() where m.id = message;
  else
    update public.app_work_task_messages m
    set reactions = list, changed_at = clock_timestamp() where m.id = message;
  end if;
  return list;
end;
$$;

-- The sender or the Super Admin. Gives back the files so the server can remove them.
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
        deleted_at = now(), changed_at = clock_timestamp()
    where m.id = message;
  else
    update public.app_work_task_messages m
    set body = '', files = '[]', reactions = '[]',
        deleted_at = now(), changed_at = clock_timestamp()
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

revoke all on function public.app_chat_react(text, uuid, text) from public, anon;
revoke all on function public.app_chat_delete(text, uuid) from public, anon;
grant execute on function public.app_chat_react(text, uuid, text) to authenticated;
grant execute on function public.app_chat_delete(text, uuid) to authenticated;
