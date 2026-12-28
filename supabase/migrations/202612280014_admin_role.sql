-- The Admin role (28 Dec 2026).
-- An Admin has the rights of the Super Admin, in the tabs that are on for them.
-- Accounts, roles and access stay with the Super Admin.

alter table public.app_profiles drop constraint app_profiles_member_type_check;
alter table public.app_profiles add constraint app_profiles_member_type_check
  check (
    member_type in ('user', 'developer', 'sales')
    or (member_type = 'admin' and role = 'owner')
  );

-- is_owner() is true for both. This one is only the Super Admin.
create or replace function private.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.app_profiles p
    where p.id = (select auth.uid()) and p.is_active and p.archived_at is null
      and p.role = 'owner' and p.member_type <> 'admin'
  )
$$;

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
      and (
        (p.role = 'owner' and p.member_type <> 'admin')
        or p.tab_access ->> tab in (need, 'write')
      )
  );
$$;

-- Sees everything in a tab: the Super Admin, or an Admin who has the tab.
create or replace function private.runs_tab(tab text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(private.is_owner() and private.can_see(tab), false)
$$;

revoke all on function private.is_super_admin(), private.runs_tab(text) from public, anon;
grant execute on function private.is_super_admin(), private.runs_tab(text) to authenticated;

-- Tabs that only an Admin can be given are taken away with the role.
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
      "sales_warm": "write",
      "sales_campaigns": "write",
      "sales_pipeline": "write",
      "sales_meetings": "write",
      "sales_calendar": "write",
      "sales_jobs": "write"
    }'::jsonb else '{}'::jsonb end;
  end if;

  if new.role <> 'owner' then
    other_tabs := other_tabs - array['confidential', 'employees', 'performance'];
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

drop trigger app_profiles_tabs on public.app_profiles;
create trigger app_profiles_tabs
  before insert or update of tab_access, sales_access, role, member_type on public.app_profiles
  for each row execute function private.app_profile_tabs();

-- Accounts ------------------------------------------------------------------------

drop policy profiles_owner_insert on public.app_profiles;
create policy "Super Admin adds profiles" on public.app_profiles
  for insert to authenticated with check ((select private.is_super_admin()));

-- An Admin can still fill in the job title and phone of an employee.
create or replace function private.app_profile_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or private.is_super_admin() then
    return new;
  end if;
  if (new.role, new.member_type, new.tab_access, new.sales_access, new.sales_setup,
      new.sales_review, new.is_active, new.archived_at)
    is distinct from
     (old.role, old.member_type, old.tab_access, old.sales_access, old.sales_setup,
      old.sales_review, old.is_active, old.archived_at)
    or (new.email is distinct from old.email and new.id <> (select auth.uid()))
  then
    raise exception 'Only the Super Admin can change accounts and access.' using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function private.app_profile_guard() from public, anon, authenticated;
create trigger app_profiles_guard
  before update on public.app_profiles
  for each row execute function private.app_profile_guard();

-- Sales ---------------------------------------------------------------------------

create or replace function private.in_sales(target uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.app_profiles p
    where p.id = target
      and p.is_active
      and p.archived_at is null
      and ((p.role = 'owner' and p.member_type <> 'admin') or p.sales_access)
  );
$$;

-- An Admin with a Sales tab also has the setup and the review.
create or replace function public.app_sales_access()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select jsonb_build_object(
      'use', me.full_access or p.sales_access,
      'write', me.full_access or me.writes,
      'setup', me.full_access or (me.writes and (p.sales_setup or p.role = 'owner')),
      'review', me.full_access or (p.sales_access and (p.sales_review or p.role = 'owner')),
      'owner', me.full_access or (p.sales_access and p.role = 'owner')
    )
    from public.app_profiles p
    cross join lateral (
      select
        p.role = 'owner' and p.member_type <> 'admin' as full_access,
        exists (
          select 1 from jsonb_each_text(p.tab_access) t
          where t.key like 'sales\_%' and t.value = 'write'
        ) as writes
    ) me
    where p.id = (select auth.uid()) and p.is_active and p.archived_at is null
  ), '{"use":false,"write":false,"setup":false,"review":false,"owner":false}'::jsonb);
$$;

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
      select
        p.role = 'owner' and p.member_type <> 'admin' as full_access,
        exists (
          select 1 from jsonb_each_text(p.tab_access) t
          where t.key like 'sales\_%' and t.value = 'write'
        ) as writes
    ) me
    where p.id = (select auth.uid())
      and p.is_active
      and p.archived_at is null
      and (
        me.full_access
        or (p.sales_access and (
          need = 'use'
          or (need = 'write' and me.writes)
          or (need = 'setup' and me.writes and (p.sales_setup or p.role = 'owner'))
          or (need = 'review' and (p.sales_review or p.role = 'owner'))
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

-- An Admin only gets the tabs that are on ------------------------------------------
-- The rules below asked is_owner(). Each now asks for its own tab, or for the Super Admin.

do $$
declare
  item record;
  code text;
  fresh text;
begin
  for item in
    select * from (values
      ('public.app_all_sessions()', 'private.is_owner()', 'private.is_super_admin()'),
      ('public.app_revoke_session(uuid)', 'private.is_owner()', 'private.is_super_admin()'),
      ('public.app_revoke_user_sessions(uuid)', 'private.is_owner()', 'private.is_super_admin()'),
      ('public.app_team_member_deletable(uuid)', 'private.is_owner()', 'private.is_super_admin()'),
      ('public.app_force_delete_team_member(uuid)', 'private.is_owner()', 'private.is_super_admin()'),
      ('public.app_sales_set_access(uuid,boolean,boolean,boolean)', 'private.is_owner()', 'private.is_super_admin()'),
      ('public.app_sales_set_access(uuid,boolean,boolean,boolean)', 'p.role <> ''owner''', '(p.role <> ''owner'' or p.member_type = ''admin'')'),
      ('public.app_sales_team()', 'private.is_owner()', 'private.is_super_admin()'),
      ('public.app_sales_team()', 'p.role = ''owner''', '(p.role = ''owner'' and p.member_type <> ''admin'')'),
      ('public.app_sales_options()', '(p.role = ''owner'' or p.sales_access)', 'private.in_sales(p.id)'),
      ('public.app_sales_reminders()', 'p.role = ''owner''', '(p.role = ''owner'' and private.in_sales(p.id))'),
      ('private.sales_fillers(public.app_sales_meetings)', 'p.role = ''owner''', '(p.role = ''owner'' and private.in_sales(p.id))'),
      ('public.app_confidential_open(uuid)', 'private.is_owner()', 'private.runs_tab(''confidential'')'),
      ('public.app_confidential_save(uuid,text,text[],text)', 'private.is_owner()', 'private.runs_tab(''confidential'')'),
      ('public.app_confidential_search(text)', 'private.is_owner()', 'private.runs_tab(''confidential'')'),
      ('public.app_confidential_tag_save(text,text)', 'private.is_owner()', 'private.runs_tab(''confidential'')'),
      ('public.app_confidential_tag_delete(text)', 'private.is_owner()', 'private.runs_tab(''confidential'')'),
      ('private.sees_project_row(uuid,uuid)', 'private.is_owner()', 'private.runs_tab(''projects'')'),
      ('private.sees_task_row(uuid,uuid,uuid,uuid)', 'private.is_owner()', 'private.runs_tab(''projects'')'),
      ('private.on_work_task(uuid)', 'private.is_owner()', 'private.runs_tab(''projects'')'),
      ('private.in_channel(uuid)', 'private.is_owner()', 'private.runs_tab(''chat'')'),
      ('private.channel_accounts(uuid)', 'a.role = ''owner''', '(a.role = ''owner'' and private.has_tab(a.id, ''projects''))'),
      ('private.runs_project_as(uuid,uuid)', 'a.role = ''owner''', 'a.role = ''owner'' and private.has_tab(a.id, ''projects'')'),
      ('private.sales_sees(uuid)', 'private.is_owner()', '(private.is_owner() and private.in_sales((select auth.uid())))')
    ) as v(name, old_text, new_text)
  loop
    code := pg_get_functiondef(item.name::regprocedure);
    fresh := replace(code, item.old_text, item.new_text);
    if fresh = code then
      raise exception '% does not have the old rule any more.', item.name;
    end if;
    execute fresh;
  end loop;

  for item in
    select p.tablename, p.policyname, p.qual, p.with_check, t.tab
    from pg_policies p
    join (values
      ('app_confidential', 'confidential'),
      ('app_confidential_tags', 'confidential'),
      ('app_employment_private', 'employees'),
      ('app_documents', 'employees'),
      ('app_people_settings', 'employees'),
      ('app_work_task_moves', 'performance'),
      ('app_client_payments', 'projects'),
      ('app_work_project_clients', 'projects')
    ) as t(name, tab) on t.name = p.tablename
    where p.schemaname = 'public'
      and concat(p.qual, p.with_check) like '%private.is_owner()%'
  loop
    execute format('alter policy %I on public.%I', item.policyname, item.tablename)
      || coalesce(' using (' || replace(item.qual, 'private.is_owner()',
        format('private.runs_tab(%L)', item.tab)) || ')', '')
      || coalesce(' with check (' || replace(item.with_check, 'private.is_owner()',
        format('private.runs_tab(%L)', item.tab)) || ')', '');
  end loop;
end;
$$;

alter policy private_documents_owner_insert on storage.objects
  with check (bucket_id = 'app-private-documents' and (select private.runs_tab('employees')));
alter policy private_documents_owner_update on storage.objects
  using (bucket_id = 'app-private-documents' and (select private.runs_tab('employees')))
  with check (bucket_id = 'app-private-documents' and (select private.runs_tab('employees')));
alter policy private_documents_owner_delete on storage.objects
  using (bucket_id = 'app-private-documents' and (select private.runs_tab('employees')));
