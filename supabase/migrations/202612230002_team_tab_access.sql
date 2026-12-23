-- Access per sidebar tab, first and last names, and changing your own email (23 Dec 2026).
--
-- app_profiles.tab_access holds one entry per tab: {"projects": "read", "chat": "write"}.
-- No entry means the tab is closed. The Super Admin always has every tab.
-- Tab names are in lib/team/tabs.ts. Anything that starts with sales_ is a Sales tab.

-- Names ---------------------------------------------------------------------------

alter table public.app_profiles
  add column first_name text not null default '',
  add column last_name text not null default '';

update public.app_profiles
set first_name = split_part(btrim(full_name), ' ', 1),
    last_name = btrim(substr(btrim(full_name), length(split_part(btrim(full_name), ' ', 1)) + 1))
where first_name = '';

-- The Team page shows the email, so fill in the ones that were never saved.
update public.app_profiles p
set email = lower(u.email)
from auth.users u
where u.id = p.id and p.email is null and u.email is not null
  and not exists (select 1 from public.app_profiles o where lower(o.email) = lower(u.email));

-- full_name is still what the rest of the portal reads, so the two stay in step.
create or replace function private.app_profile_names()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.first_name := btrim(new.first_name);
  new.last_name := btrim(new.last_name);
  if (tg_op = 'INSERT' and new.first_name = '')
    or (tg_op = 'UPDATE' and new.full_name is distinct from old.full_name
      and new.first_name = old.first_name and new.last_name = old.last_name)
  then
    new.first_name := split_part(btrim(new.full_name), ' ', 1);
    new.last_name := btrim(substr(btrim(new.full_name), length(new.first_name) + 1));
  elsif new.first_name <> '' then
    new.full_name := btrim(new.first_name || ' ' || new.last_name);
  end if;
  return new;
end;
$$;

create trigger app_profiles_names
  before insert or update of full_name, first_name, last_name on public.app_profiles
  for each row execute function private.app_profile_names();

create or replace function public.app_update_my_name(new_first text, new_last text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  first_part text := btrim(coalesce(new_first, ''));
  last_part text := btrim(coalesce(new_last, ''));
begin
  if auth.uid() is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  if length(first_part) not between 1 and 60 or length(last_part) > 60 then
    raise exception 'Give a first name. Each name can be up to 60 letters.' using errcode = 'P0001';
  end if;
  update public.app_profiles p
  set first_name = first_part, last_name = last_part, display_name = null
  where p.id = auth.uid() and p.is_active and p.archived_at is null;
end;
$$;

revoke all on function public.app_update_my_name(text, text) from public, anon;
grant execute on function public.app_update_my_name(text, text) to authenticated;

-- Server only. The server checks the password first, then changes the sign in too.
create or replace function public.app_change_email(target uuid, address text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  wanted text := lower(btrim(coalesce(address, '')));
begin
  if exists (select 1 from auth.users u where lower(u.email) = wanted and u.id <> target)
    or exists (select 1 from public.app_profiles p where lower(p.email) = wanted and p.id <> target)
    or exists (select 1 from public.app_client_registrations r where lower(r.email) = wanted)
  then
    raise exception 'Another account already uses that email.' using errcode = 'P0001';
  end if;
  update public.app_profiles p set email = wanted where p.id = target;
end;
$$;

revoke all on function public.app_change_email(uuid, text) from public, anon, authenticated;
grant execute on function public.app_change_email(uuid, text) to service_role;

-- Tabs ----------------------------------------------------------------------------

alter table public.app_profiles
  add column tab_access jsonb not null default '{"chat": "write", "projects": "write"}'
  check (jsonb_typeof(tab_access) = 'object');

update public.app_profiles
set tab_access = tab_access || '{
  "sales_today": "write",
  "sales_campaigns": "write",
  "sales_pipeline": "write",
  "sales_calendar": "write",
  "sales_jobs": "write"
}'
where sales_access;

-- The role is only a label now. It no longer opens or closes Sales.
drop trigger if exists app_profiles_member_type on public.app_profiles;
drop function if exists private.app_member_type_access();

create or replace function private.app_profile_tabs()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  other_tabs jsonb;
  sales_tabs jsonb;
begin
  select coalesce(jsonb_object_agg(t.key, t.value) filter (where t.key not like 'sales\_%'), '{}'),
         coalesce(jsonb_object_agg(t.key, t.value) filter (where t.key like 'sales\_%'), '{}')
  into other_tabs, sales_tabs
  from jsonb_each(new.tab_access) t
  where t.value in ('"read"', '"write"');

  if tg_op = 'UPDATE' and new.tab_access is not distinct from old.tab_access
    and new.sales_access is distinct from old.sales_access
  then
    -- Turned on or off from the Sales settings page.
    sales_tabs := case when new.sales_access then '{
      "sales_today": "write",
      "sales_campaigns": "write",
      "sales_pipeline": "write",
      "sales_calendar": "write",
      "sales_jobs": "write"
    }'::jsonb else '{}'::jsonb end;
  end if;

  new.tab_access := other_tabs || sales_tabs;
  new.sales_access := sales_tabs <> '{}'::jsonb;
  if not new.sales_access then
    new.sales_setup := false;
    new.sales_review := false;
  end if;
  return new;
end;
$$;

create trigger app_profiles_tabs
  before insert or update of tab_access, sales_access on public.app_profiles
  for each row execute function private.app_profile_tabs();

revoke all on function private.app_profile_names() from public, anon, authenticated;
revoke all on function private.app_profile_tabs() from public, anon, authenticated;

create or replace function private.has_tab(target uuid, tab text, need text default 'read')
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.app_profiles p
    where p.id = target and p.is_active and p.archived_at is null
      and (p.role = 'owner' or p.tab_access ->> tab in (need, 'write'))
  );
$$;

create or replace function private.can_see(tab text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$ select private.has_tab((select auth.uid()), tab) $$;

create or replace function private.can_change(tab text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$ select private.has_tab((select auth.uid()), tab, 'write') $$;

revoke all on function private.has_tab(uuid, text, text) from public, anon, authenticated;
revoke all on function private.can_see(text) from public, anon;
revoke all on function private.can_change(text) from public, anon;
grant execute on function private.can_see(text) to authenticated;
grant execute on function private.can_change(text) to authenticated;

-- Projects and tasks ----------------------------------------------------------------

alter policy "team reads people" on public.app_work_people
  using ((select private.can_see('projects')));

alter policy "team reads projects" on public.app_work_projects
  using ((select private.can_see('projects')));
alter policy "team adds projects" on public.app_work_projects
  with check ((select private.can_change('projects')));
alter policy "team edits projects" on public.app_work_projects
  using ((select private.can_change('projects')))
  with check ((select private.can_change('projects')));

alter policy "team reads tasks" on public.app_work_tasks
  using ((select private.can_see('projects')));
alter policy "team adds tasks" on public.app_work_tasks
  with check ((select private.can_change('projects')));
alter policy "team edits tasks" on public.app_work_tasks
  using ((select private.can_change('projects')))
  with check ((select private.can_change('projects')));
alter policy "owners and makers delete tasks" on public.app_work_tasks
  using (
    (select private.is_owner())
    or (created_by = (select auth.uid()) and (select private.can_change('projects')))
  );

alter policy "team reads task people" on public.app_work_task_people
  using ((select private.can_see('projects')));
alter policy "team adds task people" on public.app_work_task_people
  with check ((select private.can_change('projects')));
alter policy "team removes task people" on public.app_work_task_people
  using ((select private.can_change('projects')));

alter policy "people on the task write in its chat" on public.app_work_task_messages
  with check (
    author_id = (select auth.uid())
    and (select private.on_work_task(task_id))
    and (select private.can_change('projects'))
  );

-- Team chat -------------------------------------------------------------------------

alter policy "team reads the team chat" on public.app_team_messages
  using ((select private.can_see('chat')));
alter policy "team writes in the team chat" on public.app_team_messages
  with check (author_id = (select auth.uid()) and (select private.can_change('chat')));

alter policy "chat_files_insert" on storage.objects
  with check (
    bucket_id = 'app-chat-files'
    and private.in_chat_folder(name)
    and private.can_change(case when name like 'team/%' then 'chat' else 'projects' end)
    and (string_to_array(name, '/'))[case when name like 'team/%' then 2 else 3 end]
      = (select auth.uid())::text
  );

create or replace function public.app_team_chat_people()
returns table (id uuid, name text)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, coalesce(nullif(btrim(p.display_name), ''), p.full_name)
  from public.app_profiles p
  where (select private.can_see('chat')) and private.has_tab(p.id, 'chat')
  order by 2
$$;

-- Changes the "who can do this" line inside functions that are otherwise the same.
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
  member constant text := '(select private.current_app_role()) is not null';
  stranger constant text := '(select private.current_app_role()) is null';
begin
  perform pg_temp.swap('private.on_work_task(uuid)', member, '(select private.can_see(''projects''))');
  perform pg_temp.swap('private.in_chat_folder(text)', member, '(select private.can_see(''chat''))');

  perform pg_temp.swap('public.app_work_secret_list(uuid)', stranger, 'not (select private.can_see(''projects''))');
  perform pg_temp.swap('public.app_work_secret_value(uuid)', stranger, 'not (select private.can_see(''projects''))');
  perform pg_temp.swap('public.app_work_secret_save(uuid, uuid, text, text)', stranger, 'not (select private.can_change(''projects''))');
  perform pg_temp.swap('public.app_work_secret_delete(uuid)', stranger, 'not (select private.can_change(''projects''))');

  foreach fn in array array[
    'public.app_chat_react(text, uuid, text)',
    'public.app_chat_edit(text, uuid, text)',
    'public.app_chat_delete(text, uuid)'
  ]::regprocedure[] loop
    perform pg_temp.swap(fn, member, '(select private.can_change(''chat''))');
    perform pg_temp.swap(fn, 'private.on_work_task(m.task_id)',
      'private.on_work_task(m.task_id) and (select private.can_change(''projects''))');
  end loop;

  foreach fn in array array[
    'public.app_chat_react(text, uuid, text)',
    'public.app_chat_delete(text, uuid)',
    'private.app_work_message_stamp()'
  ]::regprocedure[] loop
    perform pg_temp.swap(fn, 'was not msg.', 'was not found.');
  end loop;

  perform pg_temp.swap('public.app_chat_here(text, boolean)',
    'if here is not null and here <> ''team'' then',
    'if here = ''team'' and not private.can_see(''chat'') then
    here := null;
  end if;
  if here is not null and here <> ''team'' then');
  perform pg_temp.swap('public.app_chat_here(text, boolean)',
    'where p.is_active and p.archived_at is null',
    'where p.is_active and p.archived_at is null
    and (here <> ''team'' or private.has_tab(p.id, ''chat''))');
end;
$$;

-- Alerts ----------------------------------------------------------------------------
-- Nobody gets an alert about a tab they can not open.

create or replace function private.deliver_notification(
  recipients uuid[],
  event_kind text,
  event_title text,
  event_body text,
  event_href text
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
    (select auth.uid()),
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

-- Sales -----------------------------------------------------------------------------
-- need: use, write, setup, review, or the names of tabs with a space between them.

create or replace function private.require_sales(need text default 'use')
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.app_profiles p
    cross join lateral (
      select exists (
        select 1 from jsonb_each_text(p.tab_access) t
        where t.key like 'sales\_%' and t.value = 'write'
      ) as writes
    ) sales
    where p.id = (select auth.uid())
      and p.is_active
      and p.archived_at is null
      and (
        p.role = 'owner'
        or (p.sales_access and (
          need = 'use'
          or (need = 'write' and sales.writes)
          or (need = 'setup' and p.sales_setup and sales.writes)
          or (need = 'review' and p.sales_review)
          or (need like 'sales\_%' and p.tab_access ?| string_to_array(need, ' '))
        ))
      )
  ) then
    return;
  end if;
  if need in ('write', 'setup') and private.in_sales((select auth.uid())) then
    raise exception 'You can look at Sales, but not change it.' using errcode = '42501';
  end if;
  raise exception 'You do not have access to this part of Sales.' using errcode = '42501';
end;
$$;

create or replace function public.app_sales_access()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select jsonb_build_object(
      'use', p.role = 'owner' or p.sales_access,
      'write', p.role = 'owner' or sales.writes,
      'setup', p.role = 'owner' or (p.sales_setup and sales.writes),
      'review', p.role = 'owner' or (p.sales_access and p.sales_review),
      'owner', p.role = 'owner'
    )
    from public.app_profiles p
    cross join lateral (
      select exists (
        select 1 from jsonb_each_text(p.tab_access) t
        where t.key like 'sales\_%' and t.value = 'write'
      ) as writes
    ) sales
    where p.id = (select auth.uid()) and p.is_active and p.archived_at is null
  ), '{"use":false,"write":false,"setup":false,"review":false,"owner":false}'::jsonb);
$$;

do $$
declare
  item record;
  plain constant text := 'private.require_sales()';
begin
  for item in
    select p.oid::regprocedure as fn,
      case p.proname
        when 'app_sales_today' then 'sales_today'
        when 'app_sales_board' then 'sales_pipeline'
        when 'app_sales_leads' then 'sales_campaigns sales_pipeline'
        when 'app_sales_campaign_list' then 'sales_campaigns'
        when 'app_sales_calendar' then 'sales_calendar'
        when 'app_sales_job_list' then 'sales_jobs'
        else 'write'
      end as need
    from pg_catalog.pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname like 'app\_sales\_%'
      and position(plain in p.prosrc) > 0
      and (p.provolatile = 'v' or p.proname in (
        'app_sales_today', 'app_sales_board', 'app_sales_leads',
        'app_sales_campaign_list', 'app_sales_calendar', 'app_sales_job_list'
      ))
  loop
    perform pg_temp.swap(item.fn, plain, format('private.require_sales(%L)', item.need));
  end loop;
end;
$$;

drop function pg_temp.swap(regprocedure, text, text);
