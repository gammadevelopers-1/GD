-- The Super Admin can take anyone out of a chat and add them back.
-- A team channel has its own list of people. Team chat and client chats are open
-- to everyone with access, so those keep a list of who was taken out.

create table public.app_chat_removed (
  -- Empty for Team chat.
  channel_id uuid references public.app_channels (id) on delete cascade,
  account_id uuid not null references auth.users (id) on delete cascade,
  removed_by uuid default auth.uid() references public.app_profiles (id) on delete set null,
  removed_at timestamptz not null default now(),
  constraint app_chat_removed_once unique nulls not distinct (channel_id, account_id)
);
create index app_chat_removed_account_idx on public.app_chat_removed (account_id);

alter table public.app_chat_removed enable row level security;
revoke all on public.app_chat_removed from public, anon, authenticated;

-- A Super Admin can open every chat, so they are never kept out.
create function private.chat_removed(hall uuid, account uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.app_chat_removed r
    where r.account_id = chat_removed.account
      and r.channel_id is not distinct from chat_removed.hall
  ) and not exists (
    select 1 from public.app_profiles p
    where p.id = chat_removed.account and p.role = 'owner'
  )
$$;

create function private.in_team_chat()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(private.can_see('chat'), false)
    and not private.chat_removed(null, (select auth.uid()))
$$;

create function private.writes_in_team_chat()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.in_team_chat() and coalesce(private.can_change('chat'), false)
$$;

create function public.app_in_team_chat()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.in_team_chat()
$$;

revoke all on function
  private.chat_removed(uuid, uuid),
  private.in_team_chat(),
  private.writes_in_team_chat(),
  public.app_in_team_chat()
from public, anon, authenticated;
grant execute on function
  private.in_team_chat(),
  private.writes_in_team_chat(),
  public.app_in_team_chat()
to authenticated;

-- Everything that asks who is in a chat ---------------------------------------------

alter policy "team reads the team chat" on public.app_team_messages
  using ((select private.in_team_chat()));
alter policy "team writes in the team chat" on public.app_team_messages
  with check (author_id = (select auth.uid()) and (select private.writes_in_team_chat()));

-- Changes one line inside functions that are otherwise the same.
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

do $$
declare
  fn regprocedure;
begin
  foreach fn in array array[
    'private.in_chat_folder(text)',
    'public.app_chat_read(text)',
    'public.app_chat_here(text, boolean)',
    'public.app_message_inbox()',
    'public.app_team_chat_people()'
  ]::regprocedure[] loop
    perform pg_temp.swap(fn, 'private.can_see(''chat'')', 'private.in_team_chat()');
  end loop;

  foreach fn in array array[
    'private.writes_chat_file(text)',
    'public.app_chat_react(text, uuid, text)',
    'public.app_chat_edit(text, uuid, text)',
    'public.app_chat_delete(text, uuid)'
  ]::regprocedure[] loop
    perform pg_temp.swap(fn, 'private.can_change(''chat'')', 'private.writes_in_team_chat()');
  end loop;

  perform pg_temp.swap(
    'private.in_channel(uuid)',
    'else private.sees_project_row(p.id, p.created_by) or private.is_work_client(p.id)',
    'else (private.sees_project_row(p.id, p.created_by) or private.is_work_client(p.id))
        and not private.chat_removed(c.id, (select auth.uid()))'
  );
  perform pg_temp.swap(
    'private.channel_accounts(uuid)',
    'where c.id = channel_accounts.channel',
    'where c.id = channel_accounts.channel and not private.chat_removed(c.id, a.id)'
  );
  perform pg_temp.swap(
    'private.deliver_notification(uuid[], text, text, text, text)',
    'then private.has_tab(profile.id, ''chat'')',
    'then private.has_tab(profile.id, ''chat'') and not private.chat_removed(null, profile.id)'
  );
  perform pg_temp.swap(
    'public.app_chat_here(text, boolean)',
    'where c.id = hall',
    'where c.id = hall and not private.chat_removed(hall, u.id)'
  );
  perform pg_temp.swap(
    'public.app_chat_here(text, boolean)',
    'private.has_tab(p.id, ''chat'')',
    '(private.has_tab(p.id, ''chat'') and not private.chat_removed(null, p.id))'
  );
  perform pg_temp.swap(
    'public.app_team_chat_people()',
    'private.has_tab(p.id, ''chat'')',
    'private.has_tab(p.id, ''chat'') and not private.chat_removed(null, p.id)'
  );
  perform pg_temp.swap(
    'public.app_client_work(uuid)',
    'join one o on c.project_id = o.id)',
    'join one o on c.project_id = o.id where private.in_channel(c.id))'
  );
  perform pg_temp.swap(
    'public.app_client_work(uuid)',
    'join public.app_channels c on c.id = m.channel_id',
    'join public.app_channels c on c.id = m.channel_id and private.in_channel(c.id)'
  );
end;
$$;

-- What the people list does ---------------------------------------------------------

-- room is 'team' or 'channel/<id>'.
create function public.app_chat_person(room text, person uuid, allowed boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  hall uuid;
  home uuid;
begin
  if not coalesce((select private.is_owner()), false) then
    raise exception 'Only the Super Admin can change who is in a chat.' using errcode = '42501';
  end if;
  if room ~ '^channel/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    select c.id, c.project_id into hall, home
    from public.app_channels c where c.id = split_part(room, '/', 2)::uuid;
  end if;
  if hall is null and room is distinct from 'team' then
    raise exception 'That chat was not found.' using errcode = 'P0001';
  end if;

  if hall is not null and home is null then
    if allowed then
      insert into public.app_channel_people (channel_id, profile_id)
      select hall, p.id from public.app_profiles p
      where p.id = person and p.is_active and p.archived_at is null
      on conflict do nothing;
    else
      delete from public.app_channel_people m
      where m.channel_id = hall and m.profile_id = person;
    end if;
  elsif allowed then
    delete from public.app_chat_removed r
    where r.account_id = person and r.channel_id is not distinct from hall;
  else
    if exists (
      select 1 from public.app_profiles p where p.id = person and p.role = 'owner'
    ) then
      raise exception 'A Super Admin can open every chat.' using errcode = 'P0001';
    end if;
    insert into public.app_chat_removed (channel_id, account_id)
    select hall, u.id from auth.users u where u.id = person
    on conflict on constraint app_chat_removed_once do nothing;
  end if;

  -- An alert for a chat someone is no longer in would open nothing.
  if not allowed then
    delete from public.app_notifications n
    where n.profile_id = person
      and n.href = case when hall is null then '/chat' else '/chat/' || hall end
      and n.kind in ('team_chat', 'channel_chat', 'channel_people');
  end if;
end;
$$;

-- Who was taken out of Team chat or a client chat, so they can be added back.
create function public.app_chat_removed_people(room text)
returns table (id uuid, name text, avatar_path text)
language sql
stable
security definer
set search_path = ''
as $$
  select r.account_id,
    coalesce(
      nullif(btrim(p.display_name), ''), p.full_name,
      nullif(btrim(u.full_name), ''), u.email, 'Someone'
    ),
    p.avatar_path
  from public.app_chat_removed r
  left join public.app_profiles p on p.id = r.account_id
  left join public.app_client_users u on u.id = r.account_id
  where (select private.is_owner())
    and private.chat_removed(r.channel_id, r.account_id)
    and case when r.channel_id is null then 'team' else 'channel/' || r.channel_id end
      = app_chat_removed_people.room
    and (p.id is null or (p.is_active and p.archived_at is null))
    and (u.id is null or u.archived_at is null)
  order by 2
$$;

revoke all on function
  public.app_chat_person(text, uuid, boolean),
  public.app_chat_removed_people(text)
from public, anon;
grant execute on function
  public.app_chat_person(text, uuid, boolean),
  public.app_chat_removed_people(text)
to authenticated;
