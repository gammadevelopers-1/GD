-- Resources on a task (23 Dec 2026): files, photos and keys, each with a line in
-- the task chat.
--
-- app_work_task_files   photos and files on a task. They live in the private bucket
--                       app-work-files at task/<task>/<account>/<uuid>-<name>. The
--                       whole team can open them, like the rest of the task. The
--                       person who added one, the people on the task and owners can
--                       remove it.
-- app_work_secrets      now also holds a task's keys (task_id instead of
--                       project_id). Only the people on the task and owners can
--                       see, change or remove them. Values stay in Supabase Vault.
-- Update lines          "added 2 photos", "removed a file: brief.pdf",
--                       "added the key STRIPE_SECRET". A value never goes in a line.

-- Update lines -------------------------------------------------------------------

alter table public.app_work_task_messages
  drop constraint app_work_task_messages_activity_check,
  add constraint app_work_task_messages_activity_check check (
    activity is null or activity in (
      'status', 'date', 'person', 'manager', 'project', 'title',
      'description', 'video', 'links', 'people', 'files', 'keys'
    )
  );

-- Lines now also come from functions the team calls (files, keys), not only from
-- triggers, so the guard asks app_work_post_update rather than the trigger depth.
-- A client can not set gd.work_update: PostgREST gives it no way to.
create or replace function private.app_work_activity_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if current_setting('gd.work_update', true) is distinct from 'on' then
    if tg_op = 'INSERT' then
      new.activity := null;
    elsif old.activity is not null and new.body is distinct from old.body
      and new.deleted_at is null then
      raise exception 'That message can not be edited.' using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;

create or replace function private.app_work_post_update(
  task uuid,
  what text,
  line text,
  rewrite boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  latest record;
begin
  perform set_config('gd.work_update', 'on', true);

  -- Rewrite this person's last line of the same kind, if nothing but their
  -- own update lines came after it.
  if rewrite then
    select m.id, m.created_at
    into latest
    from public.app_work_task_messages m
    where m.task_id = task
      and m.activity = what
      and m.author_id = auth.uid()
      and m.deleted_at is null
      and m.created_at > now() - interval '15 minutes'
    order by m.created_at desc
    limit 1;

    if latest.id is not null and not exists (
      select 1
      from public.app_work_task_messages o
      where o.task_id = task
        and o.created_at > latest.created_at
        and (o.activity is null or o.author_id is distinct from auth.uid())
    ) then
      update public.app_work_task_messages m
      set body = left(line, 4000), changed_at = clock_timestamp()
      where m.id = latest.id;
      perform set_config('gd.work_update', '', true);
      return;
    end if;
  end if;

  insert into public.app_work_task_messages (task_id, body, activity)
  values (task, left(line, 4000), what);
  perform set_config('gd.work_update', '', true);
end;
$$;

revoke all on function private.app_work_activity_guard() from public, anon, authenticated;
revoke all on function private.app_work_post_update(uuid, text, text, boolean) from public, anon, authenticated;

-- Files --------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit)
values ('app-work-files', 'app-work-files', false, 52428800)
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit;

create policy "work_files_select" on storage.objects for select to authenticated
  using (
    bucket_id = 'app-work-files'
    and (select private.current_app_role()) is not null
  );

create policy "work_files_insert" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'app-work-files'
    and (select private.current_app_role()) is not null
    and (string_to_array(name, '/'))[1] = 'task'
    and (string_to_array(name, '/'))[3] = (select auth.uid())::text
  );

create table public.app_work_task_files (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.app_work_tasks (id) on delete cascade,
  path text not null unique,
  name text not null check (length(name) between 1 and 200),
  type text not null default '',
  size bigint not null default 0,
  width int,
  height int,
  added_by uuid references public.app_profiles (id) on delete set null,
  added_by_name text not null default '',
  created_at timestamptz not null default now()
);
create index app_work_task_files_task_idx on public.app_work_task_files (task_id, created_at);

alter table public.app_work_task_files enable row level security;
revoke all on public.app_work_task_files from public, anon, authenticated;
grant select on public.app_work_task_files to authenticated;
-- No insert or delete grants: only the two functions below change this table.

create policy "team reads task files" on public.app_work_task_files
  for select to authenticated
  using ((select private.current_app_role()) is not null);

create or replace function private.app_work_is_photo(type text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(type ~ '^image/(png|jpe?g|gif|webp|avif|bmp)$', false)
$$;
revoke all on function private.app_work_is_photo(text) from public, anon, authenticated;

-- Adds files already uploaded to the person's own folder, and posts one line.
create or replace function public.app_work_task_files_add(task uuid, files jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  folder text := 'task/' || task || '/' || auth.uid() || '/';
  item jsonb;
  clean_name text;
  photos int := 0;
  names text[] := '{}';
  added int := 0;
begin
  if (select private.current_app_role()) is null then
    raise exception 'Only the team can add files.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.app_work_tasks t where t.id = task) then
    raise exception 'That task was not found.' using errcode = 'P0001';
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
    clean_name := left(coalesce(nullif(btrim(item ->> 'name'), ''), 'File'), 200);

    insert into public.app_work_task_files
      (task_id, path, name, type, size, width, height, added_by, added_by_name)
    values (
      task,
      item ->> 'path',
      clean_name,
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
      if private.app_work_is_photo(item ->> 'type') then
        photos := photos + 1;
      else
        names := names || left(clean_name, 120);
      end if;
    end if;
  end loop;

  if added > 0 then
    perform private.app_work_post_update(
      task,
      'files',
      'added ' || concat_ws(
        ' and ',
        case photos when 0 then null when 1 then 'a photo' else photos || ' photos' end,
        case cardinality(names)
          when 0 then null
          when 1 then 'a file: ' || names[1]
          else cardinality(names) || ' files: ' || array_to_string(names, ', ')
        end
      ),
      false
    );
  end if;
  return added;
end;
$$;

-- Gives back the storage path so the server can remove the file itself.
create or replace function public.app_work_task_file_delete(target uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  found_file record;
begin
  if (select private.current_app_role()) is null then
    raise exception 'Only the team can remove files.' using errcode = '42501';
  end if;

  select f.id, f.task_id, f.path, f.name, f.type, f.added_by
  into found_file
  from public.app_work_task_files f
  where f.id = target
  for update;

  if found_file.id is null then
    raise exception 'That file was not found.' using errcode = 'P0001';
  end if;
  if found_file.added_by is distinct from auth.uid()
    and not coalesce(private.on_work_task(found_file.task_id), false) then
    raise exception 'Only the person who added it, or the people on this task, can remove it.'
      using errcode = '42501';
  end if;

  delete from public.app_work_task_files f where f.id = target;
  perform private.app_work_post_update(
    found_file.task_id,
    'files',
    'removed ' || case
      when private.app_work_is_photo(found_file.type) then 'a photo'
      else 'a file: ' || left(found_file.name, 120)
    end,
    false
  );
  return found_file.path;
end;
$$;

revoke all on function public.app_work_task_files_add(uuid, jsonb) from public, anon;
revoke all on function public.app_work_task_file_delete(uuid) from public, anon;
grant execute on function public.app_work_task_files_add(uuid, jsonb) to authenticated;
grant execute on function public.app_work_task_file_delete(uuid) to authenticated;

-- Keys on a task -----------------------------------------------------------------

alter table public.app_work_secrets
  alter column project_id drop not null,
  add column task_id uuid references public.app_work_tasks (id) on delete cascade,
  add constraint app_work_secrets_one_home check ((project_id is null) <> (task_id is null));

create unique index app_work_secrets_task_key
  on public.app_work_secrets (task_id, lower(btrim(key)))
  where task_id is not null;

-- Project keys: the whole team, as before. Task keys: the people on the task.
create or replace function public.app_work_secret_value(target uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  found_task uuid;
  found_value text;
begin
  if not (select private.can_see('projects')) then
    raise exception 'Only the team can see these.' using errcode = '42501';
  end if;

  select s.task_id, d.decrypted_secret into found_task, found_value
  from public.app_work_secrets s
  join vault.decrypted_secrets d on d.id = s.secret_id
  where s.id = target;

  if found_task is not null and not coalesce(private.on_work_task(found_task), false) then
    raise exception 'Only the people on this task can see its keys.' using errcode = '42501';
  end if;
  return found_value;
end;
$$;

create or replace function public.app_work_secret_delete(target uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  found_secret record;
begin
  if not (select private.can_change('projects')) then
    raise exception 'Only the team can change these.' using errcode = '42501';
  end if;

  select s.id, s.task_id, s.key into found_secret
  from public.app_work_secrets s
  where s.id = target;

  if found_secret.task_id is not null then
    if not coalesce(private.on_work_task(found_secret.task_id), false) then
      raise exception 'Only the people on this task can change its keys.' using errcode = '42501';
    end if;
    perform private.app_work_post_update(
      found_secret.task_id, 'keys', 'removed the key ' || left(found_secret.key, 200), false
    );
  end if;

  -- The vault cleanup trigger removes the value.
  delete from public.app_work_secrets s where s.id = target;
end;
$$;

create or replace function public.app_work_task_secret_list(task uuid)
returns table (id uuid, key text, updated_at timestamptz, updated_by text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not coalesce(private.on_work_task(task), false) then
    raise exception 'Only the people on this task can see its keys.' using errcode = '42501';
  end if;

  return query
    select s.id, s.key, s.updated_at,
           coalesce(nullif(p.display_name, ''), p.full_name)
    from public.app_work_secrets s
    left join public.app_profiles p on p.id = s.updated_by
    where s.task_id = task
    order by s.created_at, lower(s.key);
end;
$$;

-- target null adds a new key; otherwise it changes that one.
-- new_value null keeps the stored value (renaming the key only).
create or replace function public.app_work_task_secret_save(
  task uuid,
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
  old_key text;
  old_value text;
  renamed boolean;
  revalued boolean;
begin
  if not coalesce(private.on_work_task(task), false) then
    raise exception 'Only the people on this task can change its keys.' using errcode = '42501';
  end if;
  if clean_key = '' then
    raise exception 'Give it a name.' using errcode = 'P0001';
  end if;
  if length(clean_key) > 200 then
    raise exception 'That name is too long.' using errcode = 'P0001';
  end if;
  if new_value is not null and length(new_value) > 20000 then
    raise exception 'That value is too long.' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.app_work_secrets s
    where s.task_id = task
      and lower(btrim(s.key)) = lower(clean_key)
      and s.id is distinct from target
  ) then
    raise exception 'This task already has a key called %.', clean_key using errcode = 'P0001';
  end if;

  if target is null then
    if new_value is null then
      raise exception 'Give it a value.' using errcode = 'P0001';
    end if;
    vault_id := vault.create_secret(new_value, null, 'app_work_secrets');
    insert into public.app_work_secrets (task_id, key, secret_id, updated_by)
    values (task, clean_key, vault_id, auth.uid())
    returning id into row_id;
    perform private.app_work_post_update(task, 'keys', 'added the key ' || clean_key, false);
    return row_id;
  end if;

  select s.secret_id, s.key, d.decrypted_secret
  into vault_id, old_key, old_value
  from public.app_work_secrets s
  left join vault.decrypted_secrets d on d.id = s.secret_id
  where s.id = target and s.task_id = task;

  if vault_id is null then
    raise exception 'That key was not found.' using errcode = 'P0001';
  end if;

  renamed := old_key is distinct from clean_key;
  revalued := new_value is not null and new_value is distinct from old_value;
  if not renamed and not revalued then
    return target;
  end if;

  if revalued then
    perform vault.update_secret(vault_id, new_value, null, 'app_work_secrets');
  end if;
  update public.app_work_secrets s
  set key = clean_key, updated_by = auth.uid(), updated_at = now()
  where s.id = target;

  perform private.app_work_post_update(
    task,
    'keys',
    case
      when renamed and revalued then
        'renamed the key ' || old_key || ' to ' || clean_key || ' and changed its value'
      when renamed then 'renamed the key ' || old_key || ' to ' || clean_key
      else 'changed the value of ' || clean_key
    end,
    false
  );
  return target;
end;
$$;

revoke all on function public.app_work_secret_value(uuid) from public, anon;
revoke all on function public.app_work_secret_delete(uuid) from public, anon;
revoke all on function public.app_work_task_secret_list(uuid) from public, anon;
revoke all on function public.app_work_task_secret_save(uuid, uuid, text, text) from public, anon;
grant execute on function public.app_work_secret_value(uuid) to authenticated;
grant execute on function public.app_work_secret_delete(uuid) to authenticated;
grant execute on function public.app_work_task_secret_list(uuid) to authenticated;
grant execute on function public.app_work_task_secret_save(uuid, uuid, text, text) to authenticated;
