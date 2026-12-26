-- Bank logins, tax numbers and backup codes. Only a Super Admin can open them.

create table public.app_confidential (
  id uuid primary key default gen_random_uuid(),
  title text not null check (title = btrim(title) and length(title) between 1 and 120),
  folder text check (folder = btrim(folder) and length(folder) between 1 and 40),
  -- The value itself is encrypted in Vault. Only app_confidential_save writes this.
  secret_id uuid not null,
  updated_by uuid references public.app_profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);

alter table public.app_confidential enable row level security;
revoke all on public.app_confidential from public, anon, authenticated;
grant select, delete on public.app_confidential to authenticated;
create policy "owner reads confidential" on public.app_confidential
  for select to authenticated using ((select private.is_owner()));
create policy "owner deletes confidential" on public.app_confidential
  for delete to authenticated using ((select private.is_owner()));

create function public.app_confidential_open(target uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (select private.is_owner()) then
    raise exception 'You cannot open this.' using errcode = '42501';
  end if;
  return (
    select d.decrypted_secret
    from public.app_confidential c
    join vault.decrypted_secrets d on d.id = c.secret_id
    where c.id = target
  );
end;
$$;

-- A null target adds a new one. A null value keeps the saved one.
create function public.app_confidential_save(
  target uuid, new_title text, new_folder text, new_value text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  clean_title text := btrim(coalesce(new_title, ''));
  clean_folder text := nullif(btrim(coalesce(new_folder, '')), '');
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
  if length(clean_folder) > 40 then
    raise exception 'A folder name can have up to 40 letters.' using errcode = 'P0001';
  end if;
  if length(clean_value) > 10000 then
    raise exception 'That is too long to keep here.' using errcode = 'P0001';
  end if;

  if target is null then
    if clean_value is null then
      raise exception 'Write what to keep.' using errcode = 'P0001';
    end if;
    insert into public.app_confidential (title, folder, secret_id, updated_by)
    values (
      clean_title, clean_folder,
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
  set title = clean_title, folder = clean_folder,
      updated_by = (select auth.uid()), updated_at = now()
  where c.id = target;
  if clean_value is not null then
    perform vault.update_secret(saved, clean_value, null, 'app_confidential');
  end if;
  return target;
end;
$$;

create function private.app_confidential_gone()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from vault.secrets v where v.id = old.secret_id;
  return null;
end;
$$;
create trigger app_confidential_gone
  after delete on public.app_confidential
  for each row execute function private.app_confidential_gone();

revoke all on function
  public.app_confidential_open(uuid),
  public.app_confidential_save(uuid, text, text, text),
  private.app_confidential_gone()
from public, anon;
grant execute on function
  public.app_confidential_open(uuid),
  public.app_confidential_save(uuid, text, text, text)
to authenticated;
