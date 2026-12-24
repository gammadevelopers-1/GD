-- The projects list in the sidebar: how often each person opens a project, and
-- which ones they pinned. Kept per account, so it is the same on every device.

create table public.app_work_project_marks (
  profile_id uuid not null references public.app_profiles (id) on delete cascade,
  project_id uuid not null references public.app_work_projects (id) on delete cascade,
  visits integer not null default 0,
  visited_at timestamptz,
  pinned_at timestamptz,
  primary key (profile_id, project_id)
);
create index app_work_project_marks_project_idx on public.app_work_project_marks (project_id);

alter table public.app_work_project_marks enable row level security;
revoke all on public.app_work_project_marks from public, anon, authenticated;
grant select on public.app_work_project_marks to authenticated;
create policy "own project marks" on public.app_work_project_marks
  for select to authenticated
  using (profile_id = (select auth.uid()));

create or replace function public.app_work_project_visit(project uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.app_work_project_marks as m (profile_id, project_id, visits, visited_at)
  select (select auth.uid()), p.id, 1, now()
  from public.app_work_projects p
  where p.id = project and private.sees_project(p.id)
  on conflict (profile_id, project_id)
    do update set visits = m.visits + 1, visited_at = now()
$$;

create or replace function public.app_work_project_pin(project uuid, pinned boolean)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.app_work_project_marks as m (profile_id, project_id, pinned_at)
  select (select auth.uid()), p.id, case when pinned then now() end
  from public.app_work_projects p
  where p.id = project and private.sees_project(p.id)
  on conflict (profile_id, project_id)
    do update set pinned_at = excluded.pinned_at
$$;

revoke all on function public.app_work_project_visit(uuid) from public, anon;
revoke all on function public.app_work_project_pin(uuid, boolean) from public, anon;
grant execute on function public.app_work_project_visit(uuid) to authenticated;
grant execute on function public.app_work_project_pin(uuid, boolean) to authenticated;
