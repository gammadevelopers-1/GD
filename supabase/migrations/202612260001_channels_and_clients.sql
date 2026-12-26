-- Chat channels and the client view (26 Dec 2026).
-- A channel is either a team one (the Super Admin names it and picks the people)
-- or the one chat a project has with its client.

create table public.app_channels (
  id uuid primary key default gen_random_uuid(),
  -- Empty for a client chat: that one goes by its project's name.
  name text not null default '' check (length(name) <= 60),
  project_id uuid unique references public.app_work_projects (id) on delete cascade,
  created_by uuid default auth.uid() references public.app_profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint app_channels_named check (project_id is not null or btrim(name) <> '')
);
create unique index app_channels_name_idx on public.app_channels (lower(name)) where project_id is null;

create table public.app_channel_people (
  channel_id uuid not null references public.app_channels (id) on delete cascade,
  profile_id uuid not null references public.app_profiles (id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (channel_id, profile_id)
);
create index app_channel_people_profile_idx on public.app_channel_people (profile_id);

create table public.app_work_project_clients (
  project_id uuid not null references public.app_work_projects (id) on delete cascade,
  client_id uuid not null references public.app_client_users (id) on delete cascade,
  added_by uuid default auth.uid() references public.app_profiles (id) on delete set null,
  added_at timestamptz not null default now(),
  primary key (project_id, client_id)
);
create index app_work_project_clients_client_idx on public.app_work_project_clients (client_id);

-- The author can be a client, so it points at the sign in and not at the team profile.
create table public.app_channel_messages (
  id uuid primary key default gen_random_uuid(),
  channel_id uuid not null references public.app_channels (id) on delete cascade,
  author_id uuid default auth.uid() references auth.users (id) on delete set null,
  author_name text not null default '',
  body text not null default '',
  created_at timestamptz not null default now(),
  files jsonb not null default '[]',
  reactions jsonb not null default '[]',
  reply_to uuid references public.app_channel_messages (id) on delete set null,
  deleted_at timestamptz,
  deleted_by uuid,
  deleted_by_name text,
  edited_at timestamptz,
  changed_at timestamptz not null default now(),
  constraint app_channel_messages_body_check check (
    length(body) <= 4000
    and (deleted_at is not null or btrim(body) <> '' or files <> '[]'::jsonb)
  )
);
create index app_channel_messages_created_idx on public.app_channel_messages (channel_id, created_at);
create index app_channel_messages_changed_idx on public.app_channel_messages (channel_id, changed_at);
create index app_channel_messages_author_idx on public.app_channel_messages (author_id);
create index app_channel_messages_reply_idx on public.app_channel_messages (reply_to);

create table public.app_channel_reads (
  channel_id uuid not null references public.app_channels (id) on delete cascade,
  reader_id uuid not null references auth.users (id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (channel_id, reader_id)
);
create index app_channel_reads_reader_idx on public.app_channel_reads (reader_id);

-- Clients are online and typing too, so this also points at the sign in.
alter table public.app_presence
  drop constraint app_presence_profile_id_fkey,
  add constraint app_presence_profile_id_fkey
    foreign key (profile_id) references auth.users (id) on delete cascade;

-- Who is in a channel -------------------------------------------------------------

create function private.is_work_client(project uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.app_work_project_clients c
    join public.app_client_users u on u.id = c.client_id and u.archived_at is null
    where c.project_id = project and c.client_id = (select auth.uid())
  )
$$;

create function private.in_channel(channel uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select case
      when c.project_id is null then
        private.is_owner()
        or (
          private.can_see('chat')
          and exists (
            select 1 from public.app_channel_people m
            where m.channel_id = c.id and m.profile_id = (select auth.uid())
          )
        )
      else private.sees_project_row(p.id, p.created_by) or private.is_work_client(p.id)
    end
    from public.app_channels c
    left join public.app_work_projects p on p.id = c.project_id
    where c.id = in_channel.channel
  ), false)
$$;

create function private.writes_in_channel(channel uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.in_channel(writes_in_channel.channel) and coalesce((
    select case
      when c.project_id is null then private.can_change('chat')
      else private.can_change('projects') or private.is_work_client(c.project_id)
    end
    from public.app_channels c
    where c.id = writes_in_channel.channel
  ), false)
$$;

-- The team accounts in a channel. These get the alerts.
create function private.channel_accounts(channel uuid)
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(a.id), array[]::uuid[])
  from public.app_channels c
  left join public.app_work_projects p on p.id = c.project_id
  join public.app_profiles a on a.is_active and a.archived_at is null
  where c.id = channel_accounts.channel
    and case
      when c.project_id is null then
        private.has_tab(a.id, 'chat')
        and exists (
          select 1 from public.app_channel_people m
          where m.channel_id = c.id and m.profile_id = a.id
        )
      else
        a.role = 'owner'
        or (
          private.has_tab(a.id, 'projects')
          and (
            p.created_by = a.id
            or exists (
              select 1 from public.app_work_tasks t
              where t.project_id = p.id
                and (
                  t.created_by = a.id
                  or exists (
                    select 1 from public.app_work_people w
                    where w.profile_id = a.id
                      and (
                        w.id in (t.person_id, t.manager_id)
                        or exists (
                          select 1 from public.app_work_task_people x
                          where x.task_id = t.id and x.person_id = w.id
                        )
                      )
                  )
                )
            )
          )
        )
    end
$$;

create function private.client_sees_face(file text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.app_profiles a
    join public.app_work_project_clients c on c.client_id = (select auth.uid())
    join public.app_channels h on h.project_id = c.project_id
    where a.avatar_path = client_sees_face.file
      and private.is_work_client(c.project_id)
      and a.id = any (private.channel_accounts(h.id))
  )
$$;

-- Every project with a client has its chat.
create function private.app_project_client_added()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.app_channels (project_id) values (new.project_id)
  on conflict (project_id) do nothing;
  return null;
end;
$$;
create trigger app_project_client_added
  after insert on public.app_work_project_clients
  for each row execute function private.app_project_client_added();

-- Rows ----------------------------------------------------------------------------

alter table public.app_channels enable row level security;
alter table public.app_channel_people enable row level security;
alter table public.app_channel_messages enable row level security;
alter table public.app_channel_reads enable row level security;
alter table public.app_work_project_clients enable row level security;
revoke all on public.app_channels, public.app_channel_people, public.app_channel_messages,
  public.app_channel_reads, public.app_work_project_clients from public, anon, authenticated;
grant select, delete on public.app_channels to authenticated;
grant select on public.app_channel_people to authenticated;
grant select, insert on public.app_channel_messages to authenticated;
grant select, insert, delete on public.app_work_project_clients to authenticated;

create policy "people in the channel see it" on public.app_channels
  for select to authenticated using (private.in_channel(id));
create policy "owners delete team channels" on public.app_channels
  for delete to authenticated using ((select private.is_owner()) and project_id is null);
create policy "people in the channel see who is in it" on public.app_channel_people
  for select to authenticated using (private.in_channel(channel_id));
create policy "people in the channel read it" on public.app_channel_messages
  for select to authenticated using ((select private.in_channel(channel_id)));
create policy "people in the channel write in it" on public.app_channel_messages
  for insert to authenticated with check (
    author_id = (select auth.uid()) and (select private.writes_in_channel(channel_id))
  );
create policy "owners and the client see project clients" on public.app_work_project_clients
  for select to authenticated using (
    (select private.is_owner()) or client_id = (select auth.uid())
  );
create policy "owners add project clients" on public.app_work_project_clients
  for insert to authenticated with check ((select private.is_owner()));
create policy "owners remove project clients" on public.app_work_project_clients
  for delete to authenticated using ((select private.is_owner()));

-- Files ---------------------------------------------------------------------------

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
    return (select private.can_see('chat'));
  elsif parts[1] in ('task', 'channel') and parts[2] ~ '^[0-9a-f-]{36}$' then
    return coalesce(
      case parts[1]
        when 'task' then private.on_work_task(parts[2]::uuid)
        else private.in_channel(parts[2]::uuid)
      end,
      false
    );
  end if;
  return false;
end;
$$;

-- Your own folder, in a chat you may write in.
create function private.writes_chat_file(file text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  parts text[] := string_to_array(file, '/');
  me text := auth.uid()::text;
begin
  if not coalesce(private.in_chat_folder(file), false) then
    return false;
  end if;
  return coalesce(
    case parts[1]
      when 'team' then parts[2] = me and private.can_change('chat')
      when 'task' then parts[3] = me and private.can_change('projects')
      else parts[3] = me and private.writes_in_channel(parts[2]::uuid)
    end,
    false
  );
end;
$$;

drop policy chat_files_insert on storage.objects;
create policy chat_files_insert on storage.objects
  for insert to authenticated with check (
    bucket_id = 'app-chat-files' and private.writes_chat_file(name)
  );
create policy avatars_client_select on storage.objects
  for select to authenticated using (
    bucket_id = 'app-avatars' and private.client_sees_face(name)
  );

-- Messages ------------------------------------------------------------------------

create or replace function private.actor_name()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select coalesce(p.display_name, p.full_name, 'Someone')
     from public.app_profiles p where p.id = (select auth.uid())),
    (select coalesce(nullif(btrim(c.full_name), ''), c.email)
     from public.app_client_users c where c.id = (select auth.uid()))
  )
$$;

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
      raise exception 'That message was not found.' using errcode = 'P0001';
    end if;
  elsif tg_table_name = 'app_channel_messages' then
    folder := 'channel/' || new.channel_id || '/';
    if new.reply_to is not null and not exists (
      select 1 from public.app_channel_messages m
      where m.id = new.reply_to and m.channel_id = new.channel_id
    ) then
      raise exception 'That message was not found.' using errcode = 'P0001';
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

create trigger app_channel_messages_stamp
  before insert on public.app_channel_messages
  for each row execute function private.app_work_message_stamp();

-- Alerts --------------------------------------------------------------------------

alter table public.app_notifications
  drop constraint if exists app_notifications_kind_known;
alter table public.app_notifications
  add constraint app_notifications_kind_known check (
    kind in (
      'env_access',
      'project_member',
      'project_lead',
      'week_planned',
      'task_assigned',
      'session_revoked',
      'sales_meeting',
      'sales_meeting_soon',
      'sales_notes_due',
      'sales_step',
      'sales_follow_up',
      'task_chat',
      'task_people',
      'team_chat',
      'channel_chat',
      'channel_people',
      'announcement'
    )
  );

-- A client has no team profile, so their alerts come from nobody.
create or replace function private.deliver_notification(
  recipients uuid[], event_kind text, event_title text, event_body text, event_href text
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.app_notifications
    (profile_id, actor_id, kind, title, body, href)
  select distinct
    profile.id,
    (select actor.id from public.app_profiles actor where actor.id = (select auth.uid())),
    event_kind,
    event_title,
    event_body,
    event_href
  from unnest(coalesce(recipients, array[]::uuid[])) as recipient(id)
  join public.app_profiles profile on profile.id = recipient.id
  where profile.is_active = true
    and profile.archived_at is null
    and profile.id is distinct from (select auth.uid())
    and case
      when event_kind = 'team_chat' then private.has_tab(profile.id, 'chat')
      when event_kind in ('task_chat', 'task_people') then private.has_tab(profile.id, 'projects')
      else true
    end;
$$;

create or replace function private.notice_tag(kind text, href text, id uuid)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when kind in ('team_chat', 'task_chat', 'task_people', 'channel_chat', 'channel_people')
      and href <> '/tasks/projects' then href
    else id::text
  end
$$;

create function private.app_channel_message_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  called uuid[] := private.chat_mentions(new.body);
  who text := coalesce(nullif(new.author_name, ''), 'Someone');
  words text := private.chat_preview(new.body, new.files);
  recipients uuid[] := private.channel_accounts(new.channel_id);
  headline text;
begin
  select coalesce(p.name || ' client chat', c.name) into headline
  from public.app_channels c
  left join public.app_work_projects p on p.id = c.project_id
  where c.id = new.channel_id;

  perform private.deliver_notification(
    array(select unnest(recipients) intersect select unnest(called)),
    'channel_chat', left(headline, 160),
    left(who || ' mentioned you: ' || words, 600), '/chat/' || new.channel_id
  );
  perform private.deliver_notification(
    array(select unnest(recipients) except select unnest(called)),
    'channel_chat', left(headline, 160),
    left(who || ': ' || words, 600), '/chat/' || new.channel_id
  );
  return null;
end;
$$;
create trigger app_channel_messages_notify
  after insert on public.app_channel_messages
  for each row execute function private.app_channel_message_notify();

-- What the chat box does ----------------------------------------------------------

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
      and (select private.can_change('chat'))
    for update;
  elsif room = 'channel' then
    select m.reactions into list from public.app_channel_messages m
    where m.id = message and m.deleted_at is null and private.writes_in_channel(m.channel_id)
    for update;
  else
    select m.reactions into list from public.app_work_task_messages m
    where m.id = message and m.deleted_at is null and private.on_work_task(m.task_id) and (select private.can_change('projects'))
    for update;
  end if;
  if list is null then
    raise exception 'That message was not found.' using errcode = 'P0001';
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
  elsif room = 'channel' then
    update public.app_channel_messages m
    set reactions = list, changed_at = clock_timestamp() where m.id = message;
  else
    update public.app_work_task_messages m
    set reactions = list, changed_at = clock_timestamp() where m.id = message;
  end if;
  return list;
end;
$$;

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
      and (select private.can_change('chat'))
      and (words <> '' or m.files <> '[]'::jsonb)
    returning m.edited_at into done;
  elsif room = 'channel' then
    update public.app_channel_messages m
    set body = words, edited_at = now(), changed_at = clock_timestamp()
    where m.id = message and m.deleted_at is null and m.author_id = auth.uid()
      and private.writes_in_channel(m.channel_id)
      and (words <> '' or m.files <> '[]'::jsonb)
    returning m.edited_at into done;
  else
    update public.app_work_task_messages m
    set body = words, edited_at = now(), changed_at = clock_timestamp()
    where m.id = message and m.deleted_at is null and m.author_id = auth.uid()
      and private.on_work_task(m.task_id) and (select private.can_change('projects'))
      and (words <> '' or m.files <> '[]'::jsonb)
    returning m.edited_at into done;
  end if;
  if done is null then
    raise exception 'That message can not be edited.' using errcode = 'P0001';
  end if;
  return done;
end;
$$;

create or replace function public.app_chat_delete(room text, message uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  msg record;
  link text;
begin
  if room = 'team' then
    select m.files, m.author_id, m.created_at into msg
    from public.app_team_messages m
    where m.id = message and m.deleted_at is null
      and (select private.can_change('chat'))
    for update;
  elsif room = 'channel' then
    select m.files, m.author_id, m.created_at into msg
    from public.app_channel_messages m
    where m.id = message and m.deleted_at is null and private.writes_in_channel(m.channel_id)
    for update;
    select '/chat/' || m.channel_id into link from public.app_channel_messages m where m.id = message;
  else
    select m.files, m.author_id, m.created_at into msg
    from public.app_work_task_messages m
    where m.id = message and m.deleted_at is null and private.on_work_task(m.task_id) and (select private.can_change('projects'))
    for update;
  end if;
  if msg.created_at is null then
    raise exception 'That message was not found.' using errcode = 'P0001';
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
  elsif room = 'channel' then
    update public.app_channel_messages m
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
  if room = 'channel' then
    delete from public.app_notifications n
    where n.kind = 'channel_chat' and n.href = link and n.created_at = msg.created_at;
  else
    delete from public.app_notifications n
    where n.kind = case when room = 'team' then 'team_chat' else 'task_chat' end
      and n.created_at = msg.created_at
      and n.actor_id is not distinct from msg.author_id;
  end if;
  return msg.files;
end;
$$;

-- room is 'team', 'channel/<id>' or the id of a task.
create or replace function public.app_chat_read(room text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  task uuid;
  hall uuid;
  link text := '/chat';
  cleared integer;
begin
  if room = 'team' then
    if not coalesce(private.can_see('chat'), false) then
      return 0;
    end if;
  elsif room ~ '^channel/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    hall := split_part(room, '/', 2)::uuid;
    if not private.in_channel(hall) then
      return 0;
    end if;
    link := '/chat/' || hall;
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

  if hall is not null then
    insert into public.app_channel_reads as r (channel_id, reader_id, read_at)
    values (hall, auth.uid(), clock_timestamp())
    on conflict (channel_id, reader_id) do update set read_at = excluded.read_at;
  else
    insert into public.app_chat_reads as r (profile_id, task_id, read_at)
    values (auth.uid(), task, clock_timestamp())
    on conflict on constraint app_chat_reads_one_each do update set read_at = excluded.read_at;
  end if;

  update public.app_notifications n
  set read_at = now()
  where n.profile_id = auth.uid()
    and n.read_at is null
    and n.href = link
    and n.kind in ('team_chat', 'task_chat', 'task_people', 'channel_chat', 'channel_people');
  get diagnostics cleared = row_count;
  return cleared;
end;
$$;

create or replace function public.app_chat_here(room text default null, typing boolean default false)
returns table (
  id uuid, name text, avatar_path text, seen_at timestamptz, online boolean, is_typing boolean, read_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  here text := app_chat_here.room;
  task uuid;
  hall uuid;
begin
  if (select private.current_app_role()) is null and not (select private.is_client_account()) then
    return;
  end if;
  if here = 'team' and not coalesce(private.can_see('chat'), false) then
    here := null;
  end if;
  if here is not null and here <> 'team' then
    if here ~ '^channel/[0-9a-f-]{36}$' and private.in_channel(split_part(here, '/', 2)::uuid) then
      hall := split_part(here, '/', 2)::uuid;
    elsif here ~ '^[0-9a-f-]{36}$' and coalesce(private.on_work_task(here::uuid), false) then
      task := here::uuid;
    else
      here := null;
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

  if hall is not null then
    return query
    with people as (
      select a.id, coalesce(nullif(btrim(a.display_name), ''), a.full_name) as name, a.avatar_path
      from public.app_profiles a
      where a.id = any (private.channel_accounts(hall)) or a.id = (select auth.uid())
      union all
      select u.id, coalesce(nullif(btrim(u.full_name), ''), u.email), null::text
      from public.app_channels c
      join public.app_work_project_clients x on x.project_id = c.project_id
      join public.app_client_users u on u.id = x.client_id and u.archived_at is null
      where c.id = hall
    )
    select p.id, p.name, p.avatar_path, s.seen_at,
      coalesce(s.seen_at > now() - interval '70 seconds', false),
      coalesce(s.typing_room = here and s.typing_at > now() - interval '7 seconds', false),
      r.read_at
    from people p
    left join public.app_presence s on s.profile_id = p.id
    left join public.app_channel_reads r on r.reader_id = p.id and r.channel_id = hall
    order by 2;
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
      and n.kind in ('team_chat', 'task_chat', 'channel_chat')
  ), rooms as (
    select t.id, t.number, t.title, t.project_id
    from public.app_work_tasks t
    where (select private.can_see('projects'))
      and '/tasks/' || t.number in (select m.href from mine m where m.kind = 'task_chat')
      and private.on_work_task(t.id)
  ), halls as (
    select c.id, c.name, c.project_id
    from public.app_channels c
    where '/chat/' || c.id in (select m.href from mine m where m.kind = 'channel_chat')
      and private.in_channel(c.id)
  ), words as (
    select null::uuid as task_id, null::uuid as channel_id,
      m.id, m.author_id, m.author_name, m.body, m.files, m.created_at
    from mine n
    join public.app_team_messages m
      on m.created_at = n.created_at and m.author_id is not distinct from n.actor_id
    where n.kind = 'team_chat' and m.deleted_at is null
      and (select private.can_see('chat'))
    union all
    select r.id, null, m.id, m.author_id, m.author_name, m.body, m.files, m.created_at
    from mine n
    join rooms r on n.href = '/tasks/' || r.number
    join public.app_work_task_messages m
      on m.task_id = r.id and m.created_at = n.created_at
      and m.author_id is not distinct from n.actor_id
    where n.kind = 'task_chat' and m.deleted_at is null and m.activity is null
    union all
    select null, h.id, m.id, m.author_id, m.author_name, m.body, m.files, m.created_at
    from mine n
    join halls h on n.href = '/chat/' || h.id
    join public.app_channel_messages m
      on m.channel_id = h.id and m.created_at = n.created_at
    where n.kind = 'channel_chat' and m.deleted_at is null
  ), ranked as (
    select w.*,
      row_number() over (
        partition by w.task_id, w.channel_id order by w.created_at desc, w.id
      ) as place
    from words w
  ), chats as (
    select w.task_id, w.channel_id, count(*) as unread, max(w.created_at) as latest,
      jsonb_agg(jsonb_build_object(
        'id', w.id, 'author_id', w.author_id, 'author_name', w.author_name,
        'avatar_path', p.avatar_path, 'body', left(w.body, 1000), 'files', w.files,
        'created_at', w.created_at
      ) order by w.created_at) filter (where w.place <= 3) as messages
    from ranked w
    left join public.app_profiles p on p.id = w.author_id
    group by w.task_id, w.channel_id
  )
  select jsonb_build_object(
    'at', now(),
    'tags', private.unread_tags((select auth.uid())),
    'chats', coalesce((
      select jsonb_agg(jsonb_build_object(
        'task_id', c.task_id, 'number', r.number,
        'channel_id', c.channel_id,
        'title', case
          when h.project_id is not null then 'Client chat'
          else coalesce(r.title, h.name)
        end,
        'project', p.name, 'logo_path', p.logo_path, 'logo_dark_path', p.logo_dark_path,
        'unread', c.unread, 'latest', c.latest, 'messages', c.messages
      ) order by c.latest desc)
      from chats c
      left join rooms r on r.id = c.task_id
      left join halls h on h.id = c.channel_id
      left join public.app_work_projects p on p.id = coalesce(r.project_id, h.project_id)
    ), '[]'::jsonb)
  )
$$;

-- The Super Admin makes a team channel or changes its name and people.
create function public.app_channel_save(target uuid, new_name text, people uuid[])
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  clean text := btrim(regexp_replace(coalesce(new_name, ''), '\s+', ' ', 'g'));
  hall uuid := target;
  added uuid[];
begin
  if not (select private.is_owner()) then
    raise exception 'Only the Super Admin can change channels.' using errcode = '42501';
  end if;
  if length(clean) not between 1 and 60 then
    raise exception 'Give the channel a name of up to 60 letters.' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.app_channels c
    where c.project_id is null and lower(c.name) = lower(clean) and c.id is distinct from target
  ) then
    raise exception 'There is already a channel with that name.' using errcode = 'P0001';
  end if;

  if hall is null then
    insert into public.app_channels (name) values (clean) returning id into hall;
  else
    update public.app_channels c set name = clean where c.id = hall and c.project_id is null;
    if not found then
      raise exception 'That channel was not found.' using errcode = 'P0001';
    end if;
  end if;

  delete from public.app_channel_people m
  where m.channel_id = hall and not m.profile_id = any (coalesce(people, array[]::uuid[]));
  with fresh as (
    insert into public.app_channel_people (channel_id, profile_id)
    select hall, p.id from public.app_profiles p
    where p.id = any (coalesce(people, array[]::uuid[])) and p.is_active and p.archived_at is null
    on conflict do nothing
    returning profile_id
  )
  select array_agg(profile_id) into added from fresh;

  -- An alert for a channel someone is no longer in would open nothing.
  delete from public.app_notifications n
  where n.href = '/chat/' || hall
    and n.kind in ('channel_chat', 'channel_people')
    and not n.profile_id = any (coalesce(people, array[]::uuid[]));

  perform private.deliver_notification(
    array(
      select unnest(added) intersect select unnest(private.channel_accounts(hall))
    ),
    'channel_people', clean,
    coalesce(private.actor_name(), 'Someone') || ' added you to this channel', '/chat/' || hall
  );
  return hall;
end;
$$;

-- The client's own page: their projects, and the tasks of one of them.
-- Titles, status and dates only. The Super Admin can open it to see what the client sees.
create function public.app_client_work(target uuid default null)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with mine as (
    select p.id, p.name, p.logo_path, p.logo_dark_path
    from public.app_work_projects p
    where private.is_work_client(p.id)
      or (p.id = app_client_work.target and (select private.is_owner()))
  ), one as (
    select m.* from mine m
    order by (m.id = app_client_work.target) desc nulls last, m.name, m.id
    limit 1
  )
  select jsonb_build_object(
    'projects', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', m.id, 'name', m.name, 'logo_path', m.logo_path, 'logo_dark_path', m.logo_dark_path
      ) order by m.name) from mine m
    ), '[]'::jsonb),
    'project', (select o.id from one o),
    'channel', (select c.id from public.app_channels c join one o on c.project_id = o.id),
    'unread', (
      select count(*)
      from public.app_channel_messages m
      join public.app_channels c on c.id = m.channel_id
      join one o on o.id = c.project_id
      left join public.app_channel_reads r
        on r.channel_id = c.id and r.reader_id = (select auth.uid())
      where m.deleted_at is null
        and m.author_id is distinct from (select auth.uid())
        and (r.read_at is null or m.created_at > r.read_at)
    ),
    'tasks', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id, 'title', t.title, 'status', t.status, 'date', t.task_date
      ) order by t.task_date, t.number)
      from public.app_work_tasks t join one o on t.project_id = o.id
    ), '[]'::jsonb)
  )
$$;

-- Clients stay signed in: only 60 days without a visit asks for the password again.
create or replace function public.app_client_touch()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  account_id uuid := (select auth.uid());
  previous timestamptz;
begin
  if account_id is null then return true; end if;

  select last_seen_at into previous
  from public.app_client_users
  where id = account_id and archived_at is null;

  if previous is not null and previous < now() - interval '60 days' then
    return true;
  end if;

  update public.app_client_users
  set last_seen_at = now()
  where id = account_id and archived_at is null;

  return false;
end;
$$;

revoke all on function
  private.is_work_client(uuid),
  private.in_channel(uuid),
  private.writes_in_channel(uuid),
  private.channel_accounts(uuid),
  private.client_sees_face(text),
  private.app_project_client_added(),
  private.writes_chat_file(text),
  private.app_channel_message_notify(),
  public.app_channel_save(uuid, text, uuid[]),
  public.app_client_work(uuid)
from public, anon;
grant execute on function
  private.is_work_client(uuid),
  private.in_channel(uuid),
  private.writes_in_channel(uuid),
  private.client_sees_face(text),
  private.writes_chat_file(text),
  public.app_channel_save(uuid, text, uuid[]),
  public.app_client_work(uuid)
to authenticated;
