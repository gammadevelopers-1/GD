-- Priority, expected hours, and who sees which task (Ghulam, 24 Dec).
--
-- priority         low, medium, high or urgent
-- expected_hours   how long the task should take, set by whoever makes it
--
-- Until now anyone with the Projects tab saw every task and project. Now a
-- person sees a task when they do it, manage it, were added to it or made it,
-- and a project when they made it or see a task in it. Owners see everything.
-- Files and keys follow the task or project they are on.

alter table public.app_work_tasks
  add column priority text not null default 'medium',
  add column expected_hours numeric(6, 2),
  add constraint app_work_tasks_priority_known
    check (priority in ('low', 'medium', 'high', 'urgent')),
  add constraint app_work_tasks_expected_hours_range
    check (expected_hours is null or (expected_hours > 0 and expected_hours <= 1000));

create index app_work_tasks_created_by_idx on public.app_work_tasks (created_by);

-- Who sees what -----------------------------------------------------------------

-- Takes the row's own values, so a task that was just added is checked too.
create or replace function private.sees_task_row(task uuid, person uuid, manager uuid, maker uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select private.is_owner()), false)
    or (
      coalesce((select private.can_see('projects')), false)
      and (
        coalesce(maker = (select auth.uid()), false)
        or exists (
          select 1
          from public.app_work_people p
          where p.profile_id = (select auth.uid())
            and (
              p.id = person
              or p.id = manager
              or exists (
                select 1 from public.app_work_task_people x
                where x.task_id = task and x.person_id = p.id
              )
            )
        )
      )
    )
$$;

create or replace function private.sees_task(task uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.app_work_tasks t
    where t.id = sees_task.task
      and private.sees_task_row(t.id, t.person_id, t.manager_id, t.created_by)
  )
$$;

create or replace function private.sees_project_row(project uuid, maker uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select private.is_owner()), false)
    or (
      coalesce((select private.can_see('projects')), false)
      and (
        coalesce(maker = (select auth.uid()), false)
        or exists (
          select 1 from public.app_work_tasks t
          where t.project_id = project
            and private.sees_task_row(t.id, t.person_id, t.manager_id, t.created_by)
        )
      )
    )
$$;

create or replace function private.sees_project(project uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.app_work_projects p
    where p.id = sees_project.project
      and private.sees_project_row(p.id, p.created_by)
  )
$$;

-- For storage paths: the id in the path is text and may not be an id at all.
create or replace function private.sees_work_path(kind text, id text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if id is null or id !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;
  return case kind
    when 'task' then private.sees_task(id::uuid)
    when 'project' then private.sees_project(id::uuid)
    else false
  end;
end;
$$;

do $$
declare
  fn regprocedure;
begin
  foreach fn in array array[
    'private.sees_task_row(uuid, uuid, uuid, uuid)',
    'private.sees_task(uuid)',
    'private.sees_project_row(uuid, uuid)',
    'private.sees_project(uuid)',
    'private.sees_work_path(text, text)'
  ]::regprocedure[] loop
    execute format('revoke all on function %s from public, anon', fn);
    execute format('grant execute on function %s to authenticated', fn);
  end loop;
end;
$$;

-- Tables ------------------------------------------------------------------------

alter policy "team reads projects" on public.app_work_projects
  using (private.sees_project_row(id, created_by));
alter policy "team adds projects" on public.app_work_projects
  with check (
    (select private.can_change('projects'))
    and (created_by = (select auth.uid()) or (select private.is_owner()))
  );
alter policy "team edits projects" on public.app_work_projects
  using ((select private.can_change('projects')) and private.sees_project_row(id, created_by))
  with check ((select private.can_change('projects')));

alter policy "team reads tasks" on public.app_work_tasks
  using (private.sees_task_row(id, person_id, manager_id, created_by));
alter policy "team adds tasks" on public.app_work_tasks
  with check (
    (select private.can_change('projects'))
    and (created_by = (select auth.uid()) or (select private.is_owner()))
    and (project_id is null or private.sees_project(project_id))
  );
alter policy "team edits tasks" on public.app_work_tasks
  using (
    (select private.can_change('projects'))
    and private.sees_task_row(id, person_id, manager_id, created_by)
  )
  with check (
    (select private.can_change('projects'))
    and (project_id is null or private.sees_project(project_id))
  );

alter policy "team reads task people" on public.app_work_task_people
  using (private.sees_task(task_id));
alter policy "team adds task people" on public.app_work_task_people
  with check ((select private.can_change('projects')) and private.sees_task(task_id));
alter policy "team removes task people" on public.app_work_task_people
  using ((select private.can_change('projects')) and private.sees_task(task_id));

alter policy "team reads task files" on public.app_work_task_files
  using (private.sees_task(task_id));

-- Who made a task or project decides who sees it, so it never changes hands.
create or replace function private.app_work_keep_maker()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null and new.created_by is distinct from old.created_by
    and not coalesce(private.is_owner(), false) then
    new.created_by := old.created_by;
  end if;
  return new;
end;
$$;
revoke all on function private.app_work_keep_maker() from public, anon, authenticated;

create trigger app_work_tasks_keep_maker
  before update of created_by on public.app_work_tasks
  for each row execute function private.app_work_keep_maker();
create trigger app_work_projects_keep_maker
  before update of created_by on public.app_work_projects
  for each row execute function private.app_work_keep_maker();

-- Files -------------------------------------------------------------------------

alter policy "work_files_select" on storage.objects
  using (
    bucket_id = 'app-work-files'
    and private.sees_work_path((string_to_array(name, '/'))[1], (string_to_array(name, '/'))[2])
  );
alter policy "work_files_insert" on storage.objects
  with check (
    bucket_id = 'app-work-files'
    and (select private.can_change('projects'))
    and (string_to_array(name, '/'))[1] = 'task'
    and private.sees_work_path('task', (string_to_array(name, '/'))[2])
    and (string_to_array(name, '/'))[3] = (select auth.uid())::text
  );
alter policy work_logos_insert on storage.objects
  with check (
    bucket_id = 'app-work-logos'
    and (select private.can_change('projects'))
    and (string_to_array(name, '/'))[1] = 'project'
    and private.sees_work_path('project', (string_to_array(name, '/'))[2])
  );

-- Functions ---------------------------------------------------------------------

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
  perform pg_temp.swap('public.app_work_task_files_add(uuid, jsonb)',
    'if not exists (select 1 from public.app_work_tasks t where t.id = task) then',
    'if not private.sees_task(task) then');
  perform pg_temp.swap('public.app_work_task_file_delete(uuid)',
    'if found_file.id is null then',
    'if found_file.id is null or not private.sees_task(found_file.task_id) then');

  perform pg_temp.swap('public.app_work_secret_list(uuid)',
    'not (select private.can_see(''projects''))',
    'not private.sees_project(project)');
  perform pg_temp.swap('public.app_work_secret_save(uuid, uuid, text, text)',
    'not (select private.can_change(''projects''))',
    'not (select private.can_change(''projects'')) or not private.sees_project(project)');

  -- These two take a key's id, which can be a project's or a task's.
  perform pg_temp.swap('public.app_work_secret_value(uuid)',
    'not (select private.can_see(''projects''))',
    'not (select private.can_see(''projects'')) or exists (
    select 1 from public.app_work_secrets s
    where s.id = target and s.project_id is not null and not private.sees_project(s.project_id)
  )');
  perform pg_temp.swap('public.app_work_secret_delete(uuid)',
    'not (select private.can_change(''projects''))',
    'not (select private.can_change(''projects'')) or exists (
    select 1 from public.app_work_secrets s
    where s.id = target and s.project_id is not null and not private.sees_project(s.project_id)
  )');
end;
$$;

-- Names with their photos, for the faces next to them. ---------------------------

create or replace function public.app_work_people_list()
returns table (id uuid, name text, profile_id uuid, avatar_path text)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.name, p.profile_id, a.avatar_path
  from public.app_work_people p
  left join public.app_profiles a on a.id = p.profile_id
  where p.is_active and (select private.can_see('projects'))
  order by p.sort, p.name
$$;
revoke all on function public.app_work_people_list() from public, anon;
grant execute on function public.app_work_people_list() to authenticated;

-- Update lines in the task chat for the two new fields --------------------------

alter table public.app_work_task_messages
  drop constraint app_work_task_messages_activity_check,
  add constraint app_work_task_messages_activity_check check (
    activity is null or activity in (
      'status', 'date', 'person', 'manager', 'project', 'title',
      'description', 'video', 'links', 'people', 'files', 'keys',
      'priority', 'hours'
    )
  );

do $$
begin
  perform pg_temp.swap('private.app_work_task_activity()',
    'if new.task_date is distinct from old.task_date then',
    'if new.priority is distinct from old.priority then
    perform private.app_work_post_update(
      new.id, ''priority'',
      ''changed the priority from '' || initcap(old.priority) || '' to '' || initcap(new.priority),
      false
    );
  end if;

  if new.expected_hours is distinct from old.expected_hours then
    perform private.app_work_post_update(
      new.id, ''hours'',
      case
        when new.expected_hours is null then ''cleared the expected hours''
        else ''set the expected hours to '' || trim_scale(new.expected_hours)
      end,
      true
    );
  end if;

  if new.task_date is distinct from old.task_date then');
end;
$$;
