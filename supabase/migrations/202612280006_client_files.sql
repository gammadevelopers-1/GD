-- Files the team and the client share on a project: the client's Resources tab (28 Dec 2026).
-- The project's own Resources stay with the team.

create table public.app_client_files (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.app_work_projects (id) on delete cascade,
  title text not null check (length(btrim(title)) between 1 and 200),
  path text not null unique,
  name text not null check (length(name) between 1 and 200),
  type text not null default '',
  size bigint not null default 0,
  added_by uuid default auth.uid() references auth.users (id) on delete set null,
  added_by_name text not null default '',
  from_client boolean not null default false,
  created_at timestamptz not null default clock_timestamp()
);
create index app_client_files_project_idx on public.app_client_files (project_id, created_at desc);
create index app_client_files_added_idx on public.app_client_files (added_by);

create function private.sees_client_files(project uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(private.is_work_client(project), false) or coalesce((
    select private.sees_project_row(p.id, p.created_by)
    from public.app_work_projects p where p.id = project
  ), false)
$$;

create function private.adds_client_files(project uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.sees_client_files(project)
    and (private.is_work_client(project) or coalesce(private.can_change('projects'), false))
$$;

-- <project>/<account>/<file>
create function private.client_file_project(file text)
returns uuid
language sql
immutable
set search_path = ''
as $$
  select case
    when split_part(file, '/', 1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then split_part(file, '/', 1)::uuid
  end
$$;

create function private.app_client_file_stamp()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not starts_with(new.path, new.project_id || '/' || auth.uid() || '/') or not exists (
    select 1 from storage.objects o where o.bucket_id = 'app-client-files' and o.name = new.path
  ) then
    raise exception 'A file did not upload.' using errcode = 'P0001';
  end if;
  new.added_by := auth.uid();
  new.added_by_name := coalesce(private.actor_name(), '');
  new.from_client := coalesce(private.is_work_client(new.project_id), false);
  return new;
end;
$$;
create trigger app_client_file_stamp
  before insert on public.app_client_files
  for each row execute function private.app_client_file_stamp();

-- One alert for everything added at once.
create function private.app_client_file_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  batch record;
begin
  for batch in
    select f.project_id, f.from_client, min(f.added_by_name) as who, count(*) as total,
      min(f.title) as title, p.name as project
    from fresh f join public.app_work_projects p on p.id = f.project_id
    group by f.project_id, f.from_client, p.name
  loop
    if batch.from_client then
      perform private.deliver_notification(
        private.project_runners(batch.project_id), 'client_file',
        left(batch.who || case when batch.total = 1 then ' added a file' else ' added ' || batch.total || ' files' end, 160),
        left(batch.project || case when batch.total = 1 then ', ' || batch.title else '' end, 600),
        '/tasks/projects/' || batch.project_id || '?open=files'
      );
    else
      perform private.tell_clients(
        private.project_clients(batch.project_id), 'client_file',
        batch.who || case when batch.total = 1 then ' shared a file' else ' shared ' || batch.total || ' files' end,
        case when batch.total = 1 then batch.title else batch.project end, private.client_page(batch.project_id, '/resources')
      );
    end if;
  end loop;
  return null;
end;
$$;
create trigger app_client_file_notify
  after insert on public.app_client_files
  referencing new table as fresh
  for each statement execute function private.app_client_file_notify();

alter table public.app_client_files enable row level security;
revoke all on public.app_client_files from public, anon, authenticated;
grant select, delete on public.app_client_files to authenticated;
grant insert (project_id, title, path, name, type, size) on public.app_client_files to authenticated;
grant update (title) on public.app_client_files to authenticated;

create policy "the team and the client see shared files" on public.app_client_files
  for select to authenticated using ((select private.sees_client_files(project_id)));
create policy "the team and the client add shared files" on public.app_client_files
  for insert to authenticated with check ((select private.adds_client_files(project_id)));
create policy "whoever added a shared file names it" on public.app_client_files
  for update to authenticated
  using (added_by = (select auth.uid()) or (select private.runs_project(project_id)))
  with check (added_by = (select auth.uid()) or (select private.runs_project(project_id)));
create policy "whoever added a shared file deletes it" on public.app_client_files
  for delete to authenticated
  using (added_by = (select auth.uid()) or (select private.runs_project(project_id)));

insert into storage.buckets (id, name, public, file_size_limit)
values ('app-client-files', 'app-client-files', false, 52428800)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;

create policy client_files_select on storage.objects
  for select to authenticated using (
    bucket_id = 'app-client-files' and private.sees_client_files(private.client_file_project(name))
  );
create policy client_files_insert on storage.objects
  for insert to authenticated with check (
    bucket_id = 'app-client-files'
    and split_part(name, '/', 2) = (select auth.uid())::text
    and private.adds_client_files(private.client_file_project(name))
  );

revoke all on function
  private.sees_client_files(uuid),
  private.adds_client_files(uuid),
  private.client_file_project(text),
  private.app_client_file_stamp(),
  private.app_client_file_notify()
from public, anon, authenticated;
grant execute on function
  private.sees_client_files(uuid),
  private.adds_client_files(uuid),
  private.client_file_project(text)
to authenticated;
