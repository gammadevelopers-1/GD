-- One message inbox, seen status, Resources on a project (Ghulam, 24 Dec).
--
-- app_chat_reads      when each person last had a chat open (task_id null is
--                     the team chat). Shows who has seen a message.
-- app_message_inbox   everything not read yet, by chat, for the dashboard and
--                     the numbers in the menu
-- app_work_task_files and app_work_projects now also hold a project's files
--                     and links, next to the keys it already had

-- Seen ---------------------------------------------------------------------------

create table public.app_chat_reads (
  profile_id uuid not null references public.app_profiles (id) on delete cascade,
  task_id uuid references public.app_work_tasks (id) on delete cascade,
  read_at timestamptz not null default now(),
  constraint app_chat_reads_one_each unique nulls not distinct (profile_id, task_id)
);
create index app_chat_reads_task_idx on public.app_chat_reads (task_id);
alter table public.app_chat_reads enable row level security;
revoke all on public.app_chat_reads from public, anon, authenticated;

-- Opening a chat: it is seen, and every alert about it is read.
create or replace function public.app_chat_read(room text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  task uuid;
  link text := '/chat';
  cleared integer;
begin
  if room = 'team' then
    if not coalesce(private.can_see('chat'), false) then
      return 0;
    end if;
  else
    if room is null or room !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      return 0;
    end if;
    task := room::uuid;
    if not coalesce(private.on_work_task(task), false) then
      return 0;
    end if;
    select '/tasks/' || t.number into link from public.app_work_tasks t where t.id = task;
  end if;

  insert into public.app_chat_reads as r (profile_id, task_id, read_at)
  values (auth.uid(), task, clock_timestamp())
  on conflict on constraint app_chat_reads_one_each do update set read_at = excluded.read_at;

  update public.app_notifications n
  set read_at = now()
  where n.profile_id = auth.uid()
    and n.read_at is null
    and n.href = link
    and n.kind in ('team_chat', 'task_chat', 'task_people');
  get diagnostics cleared = row_count;
  return cleared;
end;
$$;
revoke all on function public.app_chat_read(text) from public, anon;
grant execute on function public.app_chat_read(text) to authenticated;

-- Same as before, plus when each person last had this chat open.
drop function public.app_chat_here(text, boolean);
create function public.app_chat_here(room text default null, typing boolean default false)
returns table (
  id uuid, name text, avatar_path text, seen_at timestamptz,
  online boolean, is_typing boolean, read_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  here text := app_chat_here.room;
  task uuid;
begin
  if (select private.current_app_role()) is null then
    return;
  end if;
  if here = 'team' and not private.can_see('chat') then
    here := null;
  end if;
  if here is not null and here <> 'team' then
    if here !~ '^[0-9a-f-]{36}$' or not private.on_work_task(here::uuid) then
      here := null;
    else
      task := here::uuid;
    end if;
  end if;

  insert into public.app_presence as p (profile_id, seen_at, typing_room, typing_at)
  values (
    auth.uid(), now(),
    case when typing then here end,
    case when typing and here is not null then now() end
  )
  on conflict (profile_id) do update
  set seen_at = now(),
      typing_room = case when here is null then p.typing_room else excluded.typing_room end,
      typing_at = case when here is null then p.typing_at else excluded.typing_at end;

  if here is null then
    return;
  end if;
  return query
  select p.id,
    coalesce(nullif(btrim(p.display_name), ''), p.full_name),
    p.avatar_path,
    s.seen_at,
    coalesce(s.seen_at > now() - interval '70 seconds', false),
    coalesce(s.typing_room = here and s.typing_at > now() - interval '7 seconds', false),
    r.read_at
  from public.app_profiles p
  left join public.app_presence s on s.profile_id = p.id
  left join public.app_chat_reads r on r.profile_id = p.id and r.task_id is not distinct from task
  where p.is_active and p.archived_at is null
    and (here <> 'team' or private.has_tab(p.id, 'chat'))
  order by 2;
end;
$$;
revoke all on function public.app_chat_here(text, boolean) from public, anon;
grant execute on function public.app_chat_here(text, boolean) to authenticated;

-- Inbox --------------------------------------------------------------------------

-- Alerts about the same chat share one tag, so a phone shows one per chat.
create or replace function private.notice_tag(kind text, href text, id uuid)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when kind in ('team_chat', 'task_chat', 'task_people') and href is not null then href
    else id::text
  end
$$;
revoke all on function private.notice_tag(text, text, uuid) from public, anon, authenticated;

create or replace function private.unread_tags(target uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(distinct private.notice_tag(n.kind, n.href, n.id)), '[]'::jsonb)
  from public.app_notifications n
  where n.profile_id = target and n.read_at is null
    and n.created_at > now() - interval '30 days'
$$;
revoke all on function private.unread_tags(uuid) from public, anon, authenticated;

-- An alert is made in the same moment as its message, so the two match on time
-- and writer. Update lines ("changed the status") are not messages.
create or replace function public.app_message_inbox()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with mine as (
    select n.kind, n.href, n.actor_id, n.created_at
    from public.app_notifications n
    where n.profile_id = (select auth.uid())
      and n.read_at is null
      and n.kind in ('team_chat', 'task_chat')
  ), rooms as (
    select t.id, t.number, t.title, t.project_id
    from public.app_work_tasks t
    where (select private.can_see('projects'))
      and '/tasks/' || t.number in (select m.href from mine m where m.kind = 'task_chat')
      and private.on_work_task(t.id)
  ), words as (
    select null::uuid as task_id, m.id, m.author_id, m.author_name, m.body, m.files, m.created_at
    from mine n
    join public.app_team_messages m
      on m.created_at = n.created_at and m.author_id is not distinct from n.actor_id
    where n.kind = 'team_chat' and m.deleted_at is null
      and (select private.can_see('chat'))
    union all
    select r.id, m.id, m.author_id, m.author_name, m.body, m.files, m.created_at
    from mine n
    join rooms r on n.href = '/tasks/' || r.number
    join public.app_work_task_messages m
      on m.task_id = r.id and m.created_at = n.created_at
      and m.author_id is not distinct from n.actor_id
    where n.kind = 'task_chat' and m.deleted_at is null and m.activity is null
  ), ranked as (
    select w.*,
      row_number() over (partition by w.task_id order by w.created_at desc, w.id) as place
    from words w
  ), chats as (
    select w.task_id, count(*) as unread, max(w.created_at) as latest,
      jsonb_agg(jsonb_build_object(
        'id', w.id, 'author_id', w.author_id, 'author_name', w.author_name,
        'avatar_path', p.avatar_path, 'body', left(w.body, 1000), 'files', w.files,
        'created_at', w.created_at
      ) order by w.created_at) filter (where w.place <= 3) as messages
    from ranked w
    left join public.app_profiles p on p.id = w.author_id
    group by w.task_id
  )
  select jsonb_build_object(
    'at', now(),
    'tags', private.unread_tags((select auth.uid())),
    'chats', coalesce((
      select jsonb_agg(jsonb_build_object(
        'task_id', c.task_id, 'number', r.number, 'title', r.title,
        'project', p.name, 'logo_path', p.logo_path, 'logo_dark_path', p.logo_dark_path,
        'unread', c.unread, 'latest', c.latest, 'messages', c.messages
      ) order by c.latest desc)
      from chats c
      left join rooms r on r.id = c.task_id
      left join public.app_work_projects p on p.id = r.project_id
    ), '[]'::jsonb)
  )
$$;
revoke all on function public.app_message_inbox() from public, anon;
grant execute on function public.app_message_inbox() to authenticated;

create or replace function pg_temp.swap(fn regprocedure, old_text text, new_text text)
returns void
language plpgsql
as $$
declare
  code text := pg_get_functiondef(fn);
begin
  if position(old_text in code) = 0 then
    raise exception 'Nothing to change in %: %', fn, old_text;
  end if;
  execute replace(code, old_text, new_text);
end;
$$;

-- An owner who made a task or wrote in its chat gets its messages too, even
-- when the task's names are linked to another account.
do $$
begin
  perform pg_temp.swap('private.app_work_message_notify()',
    'select t.number, t.title, t.person_id, t.manager_id',
    'select t.number, t.title, t.person_id, t.manager_id, t.created_by');
  perform pg_temp.swap('private.app_work_message_notify()',
    'if new.activity is not null then',
    'recipients := recipients || array(
    select a.id
    from public.app_profiles a
    where a.role = ''owner'' and a.is_active and a.archived_at is null
      and a.id <> all(recipients)
      and not exists (
        select 1 from public.app_work_people w
        where w.id = told_already and w.profile_id = a.id
      )
      and (
        a.id = task_row.created_by
        or exists (
          select 1 from public.app_work_task_messages m
          where m.task_id = new.task_id and m.author_id = a.id and m.activity is null
        )
      )
  );

  if new.activity is not null then');

  -- Each alert also carries what is still unread, so the phone can take the rest away.
  perform pg_temp.swap('public.app_push_claim(text[])',
    '''href'', r.href, ''devices'', r.devices',
    '''href'', r.href, ''devices'', r.devices,
    ''tag'', private.notice_tag(r.kind, r.href, r.id), ''at'', r.created_at,
    ''unread'', private.unread_tags(r.profile_id)');
end;
$$;

-- Taking alerts away on the other devices ------------------------------------------
-- A browser allows only a few pushes a day that show nothing, then it shows a
-- notice of its own. Apple stops the notifications completely, so it gets none.

alter table public.app_push_devices
  add column quiet_day date,
  add column quiet_count integer not null default 0;

create or replace function public.app_push_quiet(target uuid, login uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  found jsonb;
begin
  with allowed as (
    update public.app_push_devices d
    set quiet_count = case when d.quiet_day = current_date then d.quiet_count + 1 else 1 end,
        quiet_day = current_date
    where d.profile_id = target
      and d.session_id is distinct from login
      and d.endpoint not like '%.push.apple.com/%'
      and (d.quiet_day is distinct from current_date or d.quiet_count < 6)
    returning d.id
  )
  select coalesce(jsonb_agg(x.item), '[]'::jsonb) into found
  from jsonb_array_elements(public.app_push_devices_of(target)) x(item)
  join allowed a on a.id = (x.item ->> 'id')::uuid;

  return jsonb_build_object(
    'devices', found, 'unread', private.unread_tags(target), 'at', now()
  );
end;
$$;
revoke all on function public.app_push_quiet(uuid, uuid) from public, anon, authenticated;
grant execute on function public.app_push_quiet(uuid, uuid) to service_role;

-- Resources on a project ----------------------------------------------------------

alter table public.app_work_projects
  add column links text not null default '' check (length(links) <= 20000),
  add column link_titles jsonb not null default '{}'::jsonb;

alter table public.app_work_task_files
  alter column task_id drop not null,
  add column project_id uuid references public.app_work_projects (id) on delete cascade,
  add constraint app_work_task_files_one_home check ((project_id is null) <> (task_id is null));
create index app_work_task_files_project_idx
  on public.app_work_task_files (project_id, created_at) where project_id is not null;

alter policy "team reads task files" on public.app_work_task_files
  using (
    case when task_id is not null then private.sees_task(task_id)
    else private.sees_project(project_id) end
  );

alter policy "work_files_insert" on storage.objects
  with check (
    bucket_id = 'app-work-files'
    and (select private.can_change('projects'))
    and (string_to_array(name, '/'))[1] in ('task', 'project')
    and private.sees_work_path((string_to_array(name, '/'))[1], (string_to_array(name, '/'))[2])
    and (string_to_array(name, '/'))[3] = (select auth.uid())::text
  );

-- Adds files already uploaded to the person's own folder of the project.
create or replace function public.app_work_project_files_add(project uuid, files jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  folder text := 'project/' || project || '/' || auth.uid() || '/';
  item jsonb;
  added int := 0;
begin
  if not coalesce((select private.can_change('projects')), false) then
    raise exception 'Only the team can add files.' using errcode = '42501';
  end if;
  if not coalesce(private.sees_project(project), false) then
    raise exception 'That project was not found.' using errcode = 'P0001';
  end if;
  if jsonb_typeof(files) is distinct from 'array' or jsonb_array_length(files) = 0 then
    raise exception 'Pick a file first.' using errcode = 'P0001';
  end if;
  if jsonb_array_length(files) > 20 then
    raise exception 'Add up to 20 files at a time.' using errcode = 'P0001';
  end if;

  for item in select value from jsonb_array_elements(files) loop
    if starts_with(item ->> 'path', folder) is not true or not exists (
      select 1 from storage.objects o
      where o.bucket_id = 'app-work-files' and o.name = item ->> 'path'
    ) then
      raise exception 'A file did not upload.' using errcode = 'P0001';
    end if;
    insert into public.app_work_task_files
      (project_id, path, name, type, size, width, height, added_by, added_by_name)
    values (
      project,
      item ->> 'path',
      left(coalesce(nullif(btrim(item ->> 'name'), ''), 'File'), 200),
      left(coalesce(item ->> 'type', ''), 120),
      greatest(coalesce((item ->> 'size')::bigint, 0), 0),
      (item ->> 'width')::int,
      (item ->> 'height')::int,
      auth.uid(),
      coalesce(private.actor_name(), '')
    )
    on conflict (path) do nothing;
    if found then
      added := added + 1;
    end if;
  end loop;
  return added;
end;
$$;

-- Gives back the storage path so the server can remove the file itself.
create or replace function public.app_work_project_file_delete(target uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  gone text;
begin
  if not coalesce((select private.can_change('projects')), false) then
    raise exception 'Only the team can remove files.' using errcode = '42501';
  end if;
  delete from public.app_work_task_files f
  where f.id = target and f.project_id is not null and private.sees_project(f.project_id)
  returning f.path into gone;
  if gone is null then
    raise exception 'That file was not found.' using errcode = 'P0001';
  end if;
  return gone;
end;
$$;

revoke all on function public.app_work_project_files_add(uuid, jsonb) from public, anon;
revoke all on function public.app_work_project_file_delete(uuid) from public, anon;
grant execute on function public.app_work_project_files_add(uuid, jsonb) to authenticated;
grant execute on function public.app_work_project_file_delete(uuid) to authenticated;
