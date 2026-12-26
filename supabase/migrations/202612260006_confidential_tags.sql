-- Confidential is a simple list with tags. Each folder becomes a tag.

create table public.app_confidential_tags (
  name text primary key check (name = btrim(name) and length(name) between 1 and 40),
  created_at timestamptz not null default clock_timestamp()
);
create unique index app_confidential_tags_name_idx on public.app_confidential_tags (lower(name));

alter table public.app_confidential_tags enable row level security;
revoke all on public.app_confidential_tags from public, anon, authenticated;
grant select on public.app_confidential_tags to authenticated;
create policy "owner reads confidential tags" on public.app_confidential_tags
  for select to authenticated using ((select private.is_owner()));

insert into public.app_confidential_tags (name, created_at)
select distinct on (lower(f.name)) f.name, f.created_at
from public.app_confidential_folders f
order by lower(f.name), f.created_at;

-- An item in Drive247 / Stripe gets both tags.
alter table public.app_confidential add column tags text[] not null default '{}';
with recursive place as (
  select c.id as item, c.folder_id as folder, 1 as step
  from public.app_confidential c
  where c.folder_id is not null
  union all
  select p.item, f.parent_id, p.step + 1
  from place p
  join public.app_confidential_folders f on f.id = p.folder
  where f.parent_id is not null
), named as (
  select p.item, t.name, max(p.step) as step
  from place p
  join public.app_confidential_folders f on f.id = p.folder
  join public.app_confidential_tags t on lower(t.name) = lower(f.name)
  group by p.item, t.name
)
update public.app_confidential c set tags = n.tags
from (select item, array_agg(name order by step desc) as tags from named group by item) n
where n.item = c.id;

drop function public.app_confidential_save(uuid, text, uuid, text);
drop function public.app_confidential_folder_save(uuid, text, uuid);
drop function public.app_confidential_folder_delete(uuid);
alter table public.app_confidential drop column folder_id;
drop table public.app_confidential_folders;

-- Makes the tags that are new. "bank" is the same tag as "Bank".
create function private.app_confidential_keep_tags(wanted text[])
returns text[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  clean text[] := array(
    select w.name
    from (
      select btrim(regexp_replace(x.tag, '\s+', ' ', 'g')) as name, x.place
      from unnest(coalesce(wanted, '{}')) with ordinality as x(tag, place)
    ) w
    where w.name <> ''
    order by w.place
  );
begin
  if cardinality(clean) > 20 then
    raise exception 'An item can have up to 20 tags.' using errcode = 'P0001';
  end if;
  if exists (select 1 from unnest(clean) as n(name) where length(n.name) > 40) then
    raise exception 'A tag can have up to 40 letters.' using errcode = 'P0001';
  end if;
  insert into public.app_confidential_tags (name)
  select n.name from unnest(clean) as n(name)
  on conflict do nothing;
  return array(
    select t.name
    from unnest(clean) with ordinality as n(name, place)
    join public.app_confidential_tags t on lower(t.name) = lower(n.name)
    group by t.name
    order by min(n.place)
  );
end;
$$;

-- A null target adds a new one. A null value keeps the saved one.
create function public.app_confidential_save(
  target uuid, new_title text, new_tags text[], new_value text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  clean_title text := btrim(coalesce(new_title, ''));
  clean_value text := nullif(btrim(coalesce(new_value, ''), E' \t\r\n'), '');
  kept text[];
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
  if target is null and clean_value is null then
    raise exception 'Write what to keep.' using errcode = 'P0001';
  end if;
  kept := private.app_confidential_keep_tags(new_tags);

  if target is null then
    insert into public.app_confidential (title, tags, secret_id, updated_by)
    values (
      clean_title, kept,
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
  set title = clean_title, tags = kept,
      updated_by = (select auth.uid()), updated_at = now()
  where c.id = target;
  if clean_value is not null then
    perform vault.update_secret(saved, clean_value, null, 'app_confidential');
  end if;
  return target;
end;
$$;

-- A null old name adds a new tag.
create function public.app_confidential_tag_save(old_name text, new_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  clean text := btrim(regexp_replace(coalesce(new_name, ''), '\s+', ' ', 'g'));
begin
  if not (select private.is_owner()) then
    raise exception 'You cannot change this.' using errcode = '42501';
  end if;
  if length(clean) not between 1 and 40 then
    raise exception 'Write a tag of up to 40 letters.' using errcode = 'P0001';
  end if;
  if old_name is null then
    insert into public.app_confidential_tags (name) values (clean);
    return;
  end if;
  update public.app_confidential_tags t set name = clean where t.name = old_name;
  if not found then
    raise exception 'That tag was not found. It may be deleted.' using errcode = 'P0001';
  end if;
  update public.app_confidential c
  set tags = array_replace(c.tags, old_name, clean)
  where old_name = any(c.tags);
exception
  when unique_violation then
    raise exception 'There is already a tag with that name.' using errcode = 'P0001';
end;
$$;

-- Takes the tag off its items too. The items stay.
create function public.app_confidential_tag_delete(tag text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (select private.is_owner()) then
    raise exception 'You cannot change this.' using errcode = '42501';
  end if;
  update public.app_confidential c
  set tags = array_remove(c.tags, tag)
  where tag = any(c.tags);
  delete from public.app_confidential_tags t where t.name = tag;
end;
$$;

-- Looks in titles, tags and values. It never gives a value back, only where it is.
-- Two letters are inside nearly every password, so a value needs three.
create function public.app_confidential_search(query text)
returns table (id uuid, title text, tags text[], in_value boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  word text := lower(btrim(coalesce(query, '')));
begin
  if not (select private.is_owner()) then
    raise exception 'You cannot open this.' using errcode = '42501';
  end if;
  if word = '' then
    return;
  end if;
  return query
  select f.id, f.title, f.tags, not f.named
  from (
    select c.id, c.title, c.tags, c.secret_id,
      strpos(lower(c.title), word) > 0
        or exists (select 1 from unnest(c.tags) as t(name) where strpos(lower(t.name), word) > 0)
        as named
    from public.app_confidential c
  ) f
  where f.named
    or (
      length(word) >= 3
      and exists (
        select 1 from vault.decrypted_secrets d
        where d.id = f.secret_id and strpos(lower(d.decrypted_secret), word) > 0
      )
    )
  order by f.named desc, f.title;
end;
$$;

revoke all on function
  private.app_confidential_keep_tags(text[]),
  public.app_confidential_save(uuid, text, text[], text),
  public.app_confidential_tag_save(text, text),
  public.app_confidential_tag_delete(text),
  public.app_confidential_search(text)
from public, anon;
grant execute on function
  public.app_confidential_save(uuid, text, text[], text),
  public.app_confidential_tag_save(text, text),
  public.app_confidential_tag_delete(text),
  public.app_confidential_search(text)
to authenticated;
