-- Tasks: one simple table for the team to manage their work (Ghulam, 21 Dec 2026).
--
-- app_work_people    the names a task can be given to (not sign-in accounts)
-- app_work_projects  the projects a task belongs to, each with its own page
-- app_work_tasks     the tasks; the week is worked out from task_date (ISO, Monday to Sunday)
-- app_work_secrets   keys and values per project (envs, passwords); the value lives
--                    encrypted in Supabase Vault and is only reached through the
--                    functions below, never through the table itself.
--
-- Anyone active on the internal team (private.current_app_role() is not null) can read
-- and write. Only owners delete tasks and projects.

create table public.app_work_people (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 60),
  sort integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index app_work_people_name_key on public.app_work_people (lower(btrim(name)));

insert into public.app_work_people (name, sort) values
  ('Ghulam', 1),
  ('Abu Bakr', 2),
  ('Hamna', 3),
  ('Haris', 4),
  ('Waheed', 5),
  ('Hamza', 6),
  ('Arsalan', 7);

create table public.app_work_projects (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 120),
  created_by uuid default auth.uid() references public.app_profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index app_work_projects_name_key on public.app_work_projects (lower(btrim(name)));

create trigger app_work_projects_updated_at
  before update on public.app_work_projects
  for each row execute function private.set_updated_at();

create sequence public.app_work_task_number_seq;

create table public.app_work_tasks (
  id uuid primary key default gen_random_uuid(),
  number integer not null unique default nextval('public.app_work_task_number_seq'),
  title text not null check (length(btrim(title)) between 1 and 200),
  project_id uuid references public.app_work_projects (id) on delete set null,
  person_id uuid references public.app_work_people (id) on delete set null,
  task_date date not null default current_date,
  status text not null default 'todo'
    check (status in ('todo', 'in_progress', 'in_review', 'done', 'blocked')),
  description text not null default '' check (length(description) <= 20000),
  video_url text check (video_url is null or length(video_url) <= 2000),
  links text not null default '' check (length(links) <= 5000),
  created_by uuid default auth.uid() references public.app_profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter sequence public.app_work_task_number_seq owned by public.app_work_tasks.number;

create index app_work_tasks_date_idx on public.app_work_tasks (task_date desc);
create index app_work_tasks_project_idx on public.app_work_tasks (project_id);
create index app_work_tasks_person_idx on public.app_work_tasks (person_id);

create trigger app_work_tasks_updated_at
  before update on public.app_work_tasks
  for each row execute function private.set_updated_at();

create table public.app_work_secrets (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.app_work_projects (id) on delete cascade,
  key text not null check (length(btrim(key)) between 1 and 200),
  secret_id uuid not null,
  updated_by uuid references public.app_profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index app_work_secrets_key on public.app_work_secrets (project_id, lower(btrim(key)));

-- Access ------------------------------------------------------------------

alter table public.app_work_people enable row level security;
alter table public.app_work_projects enable row level security;
alter table public.app_work_tasks enable row level security;
alter table public.app_work_secrets enable row level security;

revoke all on public.app_work_people, public.app_work_projects, public.app_work_tasks,
  public.app_work_secrets from public, anon, authenticated;
revoke all on sequence public.app_work_task_number_seq from public, anon, authenticated;

grant select on public.app_work_people to authenticated;
grant select, insert, update, delete on public.app_work_projects to authenticated;
grant select, insert, update, delete on public.app_work_tasks to authenticated;
grant usage on sequence public.app_work_task_number_seq to authenticated;
-- app_work_secrets: no grants on purpose. Only the definer functions touch it.

create policy "team reads people" on public.app_work_people
  for select to authenticated
  using ((select private.current_app_role()) is not null);

create policy "team reads projects" on public.app_work_projects
  for select to authenticated
  using ((select private.current_app_role()) is not null);
create policy "team adds projects" on public.app_work_projects
  for insert to authenticated
  with check ((select private.current_app_role()) is not null);
create policy "team edits projects" on public.app_work_projects
  for update to authenticated
  using ((select private.current_app_role()) is not null)
  with check ((select private.current_app_role()) is not null);
create policy "owners delete projects" on public.app_work_projects
  for delete to authenticated
  using ((select private.is_owner()));

create policy "team reads tasks" on public.app_work_tasks
  for select to authenticated
  using ((select private.current_app_role()) is not null);
create policy "team adds tasks" on public.app_work_tasks
  for insert to authenticated
  with check ((select private.current_app_role()) is not null);
create policy "team edits tasks" on public.app_work_tasks
  for update to authenticated
  using ((select private.current_app_role()) is not null)
  with check ((select private.current_app_role()) is not null);
create policy "owners delete tasks" on public.app_work_tasks
  for delete to authenticated
  using ((select private.is_owner()));

-- Keys and values -----------------------------------------------------------

create or replace function public.app_work_secret_list(project uuid)
returns table (id uuid, key text, updated_at timestamptz, updated_by text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select private.current_app_role()) is null then
    raise exception 'Only the team can see these.' using errcode = '42501';
  end if;

  return query
    select s.id, s.key, s.updated_at,
           coalesce(nullif(p.display_name, ''), p.full_name)
    from public.app_work_secrets s
    left join public.app_profiles p on p.id = s.updated_by
    where s.project_id = project
    order by lower(s.key);
end;
$$;

create or replace function public.app_work_secret_value(target uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  found_value text;
begin
  if (select private.current_app_role()) is null then
    raise exception 'Only the team can see these.' using errcode = '42501';
  end if;

  select d.decrypted_secret into found_value
  from public.app_work_secrets s
  join vault.decrypted_secrets d on d.id = s.secret_id
  where s.id = target;

  return found_value;
end;
$$;

-- target null adds a new key; otherwise it changes that one.
-- new_value null keeps the stored value (renaming the key only).
create or replace function public.app_work_secret_save(
  project uuid,
  target uuid,
  new_key text,
  new_value text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  clean_key text := btrim(coalesce(new_key, ''));
  row_id uuid;
  vault_id uuid;
begin
  if (select private.current_app_role()) is null then
    raise exception 'Only the team can change these.' using errcode = '42501';
  end if;
  if clean_key = '' then
    raise exception 'Give it a key.' using errcode = 'P0001';
  end if;
  if length(clean_key) > 200 then
    raise exception 'That key is too long.' using errcode = 'P0001';
  end if;
  if new_value is not null and length(new_value) > 20000 then
    raise exception 'That value is too long.' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.app_work_secrets s
    where s.project_id = project
      and lower(btrim(s.key)) = lower(clean_key)
      and s.id is distinct from target
  ) then
    raise exception 'This project already has a key called %.', clean_key using errcode = 'P0001';
  end if;

  if target is null then
    if new_value is null then
      raise exception 'Give it a value.' using errcode = 'P0001';
    end if;
    if not exists (select 1 from public.app_work_projects p where p.id = project) then
      raise exception 'That project was not found.' using errcode = 'P0001';
    end if;
    vault_id := vault.create_secret(new_value, null, 'app_work_secrets');
    insert into public.app_work_secrets (project_id, key, secret_id, updated_by)
    values (project, clean_key, vault_id, auth.uid())
    returning id into row_id;
    return row_id;
  end if;

  select s.secret_id into vault_id
  from public.app_work_secrets s
  where s.id = target and s.project_id = project;

  if vault_id is null then
    raise exception 'That key was not found.' using errcode = 'P0001';
  end if;

  if new_value is not null then
    perform vault.update_secret(vault_id, new_value, null, 'app_work_secrets');
  end if;

  update public.app_work_secrets s
  set key = clean_key, updated_by = auth.uid(), updated_at = now()
  where s.id = target;

  return target;
end;
$$;

create or replace function public.app_work_secret_delete(target uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select private.current_app_role()) is null then
    raise exception 'Only the team can change these.' using errcode = '42501';
  end if;

  -- The trigger below removes the vault row.
  delete from public.app_work_secrets s where s.id = target;
end;
$$;

-- Any deleted key, including the ones a deleted project takes with it, also
-- loses its encrypted value in the vault.
create or replace function private.app_work_secret_cleanup()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from vault.secrets v where v.id = old.secret_id;
  return old;
end;
$$;

create trigger app_work_secrets_vault_cleanup
  after delete on public.app_work_secrets
  for each row execute function private.app_work_secret_cleanup();

revoke all on function public.app_work_secret_list(uuid) from public, anon;
revoke all on function public.app_work_secret_value(uuid) from public, anon;
revoke all on function public.app_work_secret_save(uuid, uuid, text, text) from public, anon;
revoke all on function public.app_work_secret_delete(uuid) from public, anon;
revoke all on function private.app_work_secret_cleanup() from public, anon, authenticated;

grant execute on function public.app_work_secret_list(uuid) to authenticated;
grant execute on function public.app_work_secret_value(uuid) to authenticated;
grant execute on function public.app_work_secret_save(uuid, uuid, text, text) to authenticated;
grant execute on function public.app_work_secret_delete(uuid) to authenticated;
