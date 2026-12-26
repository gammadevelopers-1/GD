-- Folders for the Confidential tab. A folder can hold other folders.

create table public.app_confidential_folders (
  id uuid primary key default gen_random_uuid(),
  name text not null check (name = btrim(name) and length(name) between 1 and 40),
  parent_id uuid references public.app_confidential_folders (id) check (parent_id <> id),
  created_at timestamptz not null default now()
);
create unique index app_confidential_folders_name on public.app_confidential_folders (
  coalesce(parent_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(name)
);

alter table public.app_confidential_folders enable row level security;
revoke all on public.app_confidential_folders from public, anon, authenticated;
grant select on public.app_confidential_folders to authenticated;
create policy "owner reads confidential folders" on public.app_confidential_folders
  for select to authenticated using ((select private.is_owner()));

-- The folder was a word on each item. Those words become folders.
alter table public.app_confidential
  add column folder_id uuid references public.app_confidential_folders (id);
insert into public.app_confidential_folders (name)
select distinct on (lower(c.folder)) c.folder
from public.app_confidential c
where c.folder is not null
order by lower(c.folder), c.folder;
update public.app_confidential c set folder_id = f.id
from public.app_confidential_folders f
where lower(f.name) = lower(c.folder);

drop function public.app_confidential_save(uuid, text, text, text);
alter table public.app_confidential drop column folder;

-- A null target adds a new one. A null value keeps the saved one.
create function public.app_confidential_save(
  target uuid, new_title text, new_folder uuid, new_value text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  clean_title text := btrim(coalesce(new_title, ''));
  clean_value text := nullif(btrim(coalesce(new_value, ''), E' \t\r\n'), '');
  saved uuid;
  made uuid;
begin
  if not (select private.is_owner()) then
    raise exception 'You cannot change this.' using errcode = '42501';
  end if;
  if length(clean_title) not between 1 and 120 then
    raise exception 'Write a title of up to 120 letters.' using errcode = 'P0001';
  end if;
  if length(clean_value) > 10000 then
    raise exception 'That is too long to keep here.' using errcode = 'P0001';
  end if;
  if new_folder is not null then
    perform 1 from public.app_confidential_folders f where f.id = new_folder for key share;
    if not found then
      raise exception 'That folder was not found. It may be deleted.' using errcode = 'P0001';
    end if;
  end if;

  if target is null then
    if clean_value is null then
      raise exception 'Write what to keep.' using errcode = 'P0001';
    end if;
    insert into public.app_confidential (title, folder_id, secret_id, updated_by)
    values (
      clean_title, new_folder,
      vault.create_secret(clean_value, null, 'app_confidential'), (select auth.uid())
    )
    returning id into made;
    return made;
  end if;

  select c.secret_id into saved from public.app_confidential c where c.id = target for update;
  if not found then
    raise exception 'That was not found. It may be deleted.' using errcode = 'P0001';
  end if;
  update public.app_confidential c
  set title = clean_title, folder_id = new_folder,
      updated_by = (select auth.uid()), updated_at = now()
  where c.id = target;
  if clean_value is not null then
    perform vault.update_secret(saved, clean_value, null, 'app_confidential');
  end if;
  return target;
end;
$$;

-- A null target adds a new folder. A null parent puts it at the top.
create function public.app_confidential_folder_save(
  target uuid, new_name text, new_parent uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  clean text := btrim(coalesce(new_name, ''));
  made uuid;
begin
  if not (select private.is_owner()) then
    raise exception 'You cannot change this.' using errcode = '42501';
  end if;
  if length(clean) not between 1 and 40 then
    raise exception 'Write a folder name of up to 40 letters.' using errcode = 'P0001';
  end if;
  -- One change at a time, so two moves cannot put folders inside each other.
  lock table public.app_confidential_folders in share row exclusive mode;
  if new_parent is not null
    and not exists (select 1 from public.app_confidential_folders f where f.id = new_parent)
  then
    raise exception 'That folder was not found. It may be deleted.' using errcode = 'P0001';
  end if;

  if target is null then
    insert into public.app_confidential_folders (name, parent_id)
    values (clean, new_parent)
    returning id into made;
    return made;
  end if;

  if exists (
    with recursive above as (
      select f.id, f.parent_id from public.app_confidential_folders f where f.id = new_parent
      union
      select f.id, f.parent_id
      from public.app_confidential_folders f
      join above on f.id = above.parent_id
    )
    select 1 from above where above.id = target
  ) then
    raise exception 'A folder cannot go inside itself.' using errcode = 'P0001';
  end if;
  update public.app_confidential_folders f
  set name = clean, parent_id = new_parent
  where f.id = target;
  if not found then
    raise exception 'That folder was not found. It may be deleted.' using errcode = 'P0001';
  end if;
  return target;
exception
  when unique_violation then
    raise exception 'There is already a folder with that name there.' using errcode = 'P0001';
end;
$$;

-- Only the folder goes. What is inside moves up one level.
create function public.app_confidential_folder_delete(target uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  above uuid;
begin
  if not (select private.is_owner()) then
    raise exception 'You cannot change this.' using errcode = '42501';
  end if;
  lock table public.app_confidential_folders in share row exclusive mode;
  -- Frees the name, in case a folder inside has the same one.
  update public.app_confidential_folders f set name = f.id::text
  where f.id = target
  returning f.parent_id into above;
  if not found then
    raise exception 'That folder was not found. It may be deleted.' using errcode = 'P0001';
  end if;
  update public.app_confidential c set folder_id = above where c.folder_id = target;
  update public.app_confidential_folders f set parent_id = above where f.parent_id = target;
  delete from public.app_confidential_folders f where f.id = target;
exception
  when unique_violation then
    raise exception 'A folder inside has the same name as one outside. Rename one first.'
      using errcode = 'P0001';
end;
$$;

revoke all on function
  public.app_confidential_save(uuid, text, uuid, text),
  public.app_confidential_folder_save(uuid, text, uuid),
  public.app_confidential_folder_delete(uuid)
from public, anon;
grant execute on function
  public.app_confidential_save(uuid, text, uuid, text),
  public.app_confidential_folder_save(uuid, text, uuid),
  public.app_confidential_folder_delete(uuid)
to authenticated;
