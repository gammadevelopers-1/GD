-- Clients get the bell, phone notifications and more than one chat room (28 Dec 2026).

-- Alerts can go to a client too, so they point at the sign in and not at the team profile.
alter table public.app_notifications
  drop constraint app_notifications_profile_id_fkey,
  add constraint app_notifications_profile_id_fkey
    foreign key (profile_id) references auth.users (id) on delete cascade;
alter table public.app_push_devices
  drop constraint app_push_devices_profile_id_fkey,
  add constraint app_push_devices_profile_id_fkey
    foreign key (profile_id) references auth.users (id) on delete cascade;

alter table public.app_notifications drop constraint app_notifications_kind_known;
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
      'announcement',
      'contract',
      'client_meeting',
      'client_file'
    )
  );

-- Read from the client's own browser. Empty until they open the portal.
alter table public.app_client_users
  add column timezone text not null default '' check (length(timezone) <= 64);

create function public.app_client_zone(zone text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if length(coalesce(zone, '')) not between 1 and 64 then
    return;
  end if;
  begin
    perform now() at time zone zone;
  exception when others then
    return;
  end;
  update public.app_client_users u set timezone = zone
  where u.id = (select auth.uid()) and u.archived_at is null and u.timezone <> zone;
end;
$$;
revoke all on function public.app_client_zone(text) from public, anon;
grant execute on function public.app_client_zone(text) to authenticated;

-- Who runs a project: the Super Admin, whoever made it, and the managers of its tasks --

create function private.runs_project_as(project uuid, account uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.app_profiles a
    where a.id = account and a.is_active and a.archived_at is null and a.role = 'owner'
  ) or (
    private.has_tab(account, 'projects', 'write')
    and (
      exists (
        select 1 from public.app_work_projects p
        where p.id = project and p.created_by = account
      )
      or exists (
        select 1
        from public.app_work_tasks t
        join public.app_work_people w on w.id = t.manager_id
        where t.project_id = project and w.profile_id = account
      )
    )
  )
$$;

create function private.runs_project(project uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.runs_project_as(project, (select auth.uid()))
$$;

create function private.project_runners(project uuid)
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(a.id), array[]::uuid[])
  from public.app_profiles a
  where a.is_active and a.archived_at is null and private.runs_project_as(project, a.id)
$$;

create function private.project_clients(project uuid)
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(u.id), array[]::uuid[])
  from public.app_work_project_clients c
  join public.app_client_users u on u.id = c.client_id and u.archived_at is null
  where c.project_id = project
$$;

-- The same as deliver_notification, for client accounts.
create function private.tell_clients(
  recipients uuid[], event_kind text, event_title text, event_body text, event_href text
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.app_notifications (profile_id, kind, title, body, href)
  select distinct u.id, event_kind, left(event_title, 160), left(event_body, 600), event_href
  from unnest(coalesce(recipients, array[]::uuid[])) as r(id)
  join public.app_client_users u on u.id = r.id and u.archived_at is null
  where u.id is distinct from (select auth.uid())
$$;

revoke all on function
  private.runs_project_as(uuid, uuid),
  private.runs_project(uuid),
  private.project_runners(uuid),
  private.project_clients(uuid),
  private.tell_clients(uuid[], text, text, text, text)
from public, anon, authenticated;
grant execute on function private.runs_project(uuid) to authenticated;

-- Where a client opens something of a project.
create function private.client_page(project uuid, place text default '')
returns text
language sql
immutable
set search_path = ''
as $$
  select '/portal/project/' || project || place
$$;
revoke all on function private.client_page(uuid, text) from public, anon, authenticated;

-- Phone and browser notifications -------------------------------------------------

create or replace function public.app_push_save(endpoint text, p256dh text, auth text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  login uuid := nullif((select auth.jwt()) ->> 'session_id', '')::uuid;
begin
  if login is null or not (
    (select private.current_app_role()) is not null or (select private.is_client_account())
  ) then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;

  insert into public.app_push_devices as d (profile_id, session_id, endpoint, p256dh, auth)
  values (me, login, app_push_save.endpoint, app_push_save.p256dh, app_push_save.auth)
  on conflict on constraint app_push_devices_endpoint_key do update
  set profile_id = excluded.profile_id, session_id = excluded.session_id,
      p256dh = excluded.p256dh, auth = excluded.auth, seen_at = now();

  -- One login is one browser, so an older address of the same login is out of date.
  delete from public.app_push_devices d
  where d.session_id = login and d.endpoint <> app_push_save.endpoint;

  delete from public.app_push_devices d
  where d.profile_id = me and d.id not in (
    select k.id from public.app_push_devices k where k.profile_id = me order by k.seen_at desc limit 10
  );
end;
$$;

create or replace function public.app_push_devices_of(target uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', d.id, 'endpoint', d.endpoint, 'p256dh', d.p256dh, 'auth', d.auth)), '[]'::jsonb)
  from public.app_push_devices d
  join auth.sessions s on s.id = d.session_id and s.user_id = d.profile_id
  where d.profile_id = target and (s.not_after is null or s.not_after > now())
    and (
      exists (
        select 1 from public.app_profiles p
        where p.id = target and p.is_active and p.archived_at is null
      )
      or exists (
        select 1 from public.app_client_users u where u.id = target and u.archived_at is null
      )
    );
$$;

-- More than one room with a client ------------------------------------------------
-- A room with a project and no name is the client chat everyone on the project is in.
-- A room with a project and a name is for the client and the people picked for it.

alter table public.app_channels drop constraint app_channels_project_id_key;
create unique index app_channels_client_chat_idx on public.app_channels (project_id)
  where name = '';
create unique index app_channels_client_room_idx on public.app_channels (project_id, lower(name))
  where project_id is not null and name <> '';

create or replace function private.app_project_client_added()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.app_channels (project_id) values (new.project_id)
  on conflict (project_id) where name = '' do nothing;
  return null;
end;
$$;

create or replace function private.in_channel(channel uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select case
      when c.project_id is not null and private.is_work_client(c.project_id) then
        not private.chat_removed(c.id, (select auth.uid()))
      when c.project_id is not null and c.name = '' then
        private.sees_project_row(p.id, p.created_by)
        and not private.chat_removed(c.id, (select auth.uid()))
      else
        private.is_owner()
        or (
          private.can_see('chat')
          and exists (
            select 1 from public.app_channel_people m
            where m.channel_id = c.id and m.profile_id = (select auth.uid())
          )
        )
    end
    from public.app_channels c
    left join public.app_work_projects p on p.id = c.project_id
    where c.id = in_channel.channel
  ), false)
$$;

create or replace function private.writes_in_channel(channel uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.in_channel(writes_in_channel.channel) and coalesce((
    select case
      when c.project_id is not null and private.is_work_client(c.project_id) then true
      when c.project_id is not null and c.name = '' then private.can_change('projects')
      else private.can_change('chat')
    end
    from public.app_channels c
    where c.id = writes_in_channel.channel
  ), false)
$$;

create function private.channel_clients(channel uuid)
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(u.id), array[]::uuid[])
  from public.app_channels c
  join public.app_work_project_clients x on x.project_id = c.project_id
  join public.app_client_users u on u.id = x.client_id and u.archived_at is null
  where c.id = channel_clients.channel and not private.chat_removed(c.id, u.id)
$$;
revoke all on function private.channel_clients(uuid) from public, anon, authenticated;

alter policy "owners delete team channels" on public.app_channels
  using ((select private.is_owner()) and (project_id is null or name <> ''));

create or replace function private.app_channel_message_notify()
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
  outside text;
  home uuid;
begin
  select
    c.project_id,
    case
      when c.project_id is null then c.name
      when c.name = '' then p.name || ' client chat'
      else p.name || ' client chat, ' || c.name
    end,
    coalesce(nullif(c.name, ''), p.name)
  into home, headline, outside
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
  perform private.tell_clients(
    private.channel_clients(new.channel_id), 'channel_chat', outside,
    who || ': ' || words, private.client_page(home, '/chat/' || new.channel_id)
  );
  return null;
end;
$$;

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
begin
  perform pg_temp.swap(
    'private.channel_accounts(uuid)',
    'when c.project_id is null then',
    'when c.project_id is null or c.name <> '''' then'
  );
  -- A client's alert ends the same but starts with their project.
  perform pg_temp.swap(
    'public.app_chat_read(text)',
    'and n.href = link',
    'and right(n.href, length(link)) = link'
  );
  perform pg_temp.swap(
    'public.app_chat_delete(text, uuid)',
    'n.href = link',
    'right(n.href, length(link)) = link'
  );
  perform pg_temp.swap(
    'public.app_message_inbox()',
    'when h.project_id is not null then ''Client chat''',
    'when h.project_id is not null and h.name = '''' then ''Client chat'''
  );
end;
$$;

drop function public.app_channel_save(uuid, text, uuid[]);
create function public.app_channel_save(
  target uuid, new_name text, people uuid[], home uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  clean text := btrim(regexp_replace(coalesce(new_name, ''), '\s+', ' ', 'g'));
  hall uuid := target;
  place uuid := home;
  added uuid[];
begin
  if not (select private.is_owner()) then
    raise exception 'Only the Super Admin can change channels.' using errcode = '42501';
  end if;
  if length(clean) not between 1 and 60 then
    raise exception 'Give the channel a name of up to 60 letters.' using errcode = 'P0001';
  end if;
  if target is not null then
    select c.project_id into place from public.app_channels c
    where c.id = target and (c.project_id is null or c.name <> '');
    if not found then
      raise exception 'That channel was not found.' using errcode = 'P0001';
    end if;
  elsif home is not null and cardinality(private.project_clients(home)) = 0 then
    raise exception 'Invite the client to the project first.' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.app_channels c
    where c.project_id is not distinct from place
      and lower(c.name) = lower(clean) and c.id is distinct from target
  ) then
    raise exception 'There is already a channel with that name.' using errcode = 'P0001';
  end if;

  if hall is null then
    insert into public.app_channels (name, project_id) values (clean, place) returning id into hall;
  else
    update public.app_channels c set name = clean where c.id = hall;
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
  if target is null and place is not null then
    perform private.tell_clients(
      private.channel_clients(hall), 'channel_people', clean,
      coalesce(private.actor_name(), 'Someone') || ' opened this chat with you',
      private.client_page(place, '/chat/' || hall)
    );
  end if;
  return hall;
end;
$$;
revoke all on function public.app_channel_save(uuid, text, uuid[], uuid) from public, anon;
grant execute on function public.app_channel_save(uuid, text, uuid[], uuid) to authenticated;

-- A picked team member is on the room's own list. A client is kept out by the other list.
create or replace function public.app_chat_person(room text, person uuid, allowed boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  hall uuid;
  own_list boolean;
begin
  if not coalesce((select private.is_owner()), false) then
    raise exception 'Only the Super Admin can change who is in a chat.' using errcode = '42501';
  end if;
  if room ~ '^channel/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    select c.id, c.project_id is null or c.name <> '' into hall, own_list
    from public.app_channels c where c.id = split_part(room, '/', 2)::uuid;
  end if;
  if hall is null and room is distinct from 'team' then
    raise exception 'That chat was not found.' using errcode = 'P0001';
  end if;

  if own_list and exists (select 1 from public.app_profiles p where p.id = person) then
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
      and n.href like '%' || case when hall is null then '/chat' else '/chat/' || hall end
      and n.kind in ('team_chat', 'channel_chat', 'channel_people');
  end if;
end;
$$;

-- What the client's pages show ----------------------------------------------------

create or replace function public.app_client_work(target uuid default null)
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
  ), rooms as (
    select c.id, c.name, (
      select count(*)
      from public.app_channel_messages m
      left join public.app_channel_reads r
        on r.channel_id = c.id and r.reader_id = (select auth.uid())
      where m.channel_id = c.id and m.deleted_at is null
        and m.author_id is distinct from (select auth.uid())
        and (r.read_at is null or m.created_at > r.read_at)
    ) as unread
    from public.app_channels c
    join one o on o.id = c.project_id
    where private.in_channel(c.id)
  )
  select jsonb_build_object(
    'projects', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', m.id, 'name', m.name, 'logo_path', m.logo_path, 'logo_dark_path', m.logo_dark_path
      ) order by m.name) from mine m
    ), '[]'::jsonb),
    'project', (select o.id from one o),
    'channel', (select r.id from rooms r where r.name = ''),
    'unread', (select coalesce(sum(r.unread), 0) from rooms r),
    'rooms', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'name', r.name, 'unread', r.unread)
        order by r.name <> '', lower(r.name))
      from rooms r
    ), '[]'::jsonb),
    'timezone', (select u.timezone from public.app_client_users u where u.id = (select auth.uid())),
    'tasks', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id, 'title', t.title, 'status', t.status, 'date', t.task_date
      ) order by t.task_date, t.number)
      from public.app_work_tasks t join one o on t.project_id = o.id
    ), '[]'::jsonb)
  )
$$;
