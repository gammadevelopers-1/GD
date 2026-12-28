-- Finances in dollars and rupees, tags, a hand typed rate and the money there was at the start.
-- Everything logged before this was in rupees, so that stays the default here.

alter table public.app_money
  alter column amount type numeric(14, 2),
  add column currency text not null default 'PKR' check (currency in ('PKR', 'USD')),
  add column tags text[] not null default '{}' check (cardinality(tags) <= 20);
grant insert (currency, tags), update (currency, tags) on public.app_money to authenticated;

-- One row for the whole company.
create table public.app_money_settings (
  only_row boolean primary key default true check (only_row),
  -- Rupees for one dollar, typed on the page.
  rate numeric(10, 2) not null default 265 check (rate between 1 and 100000),
  start_pkr numeric(14, 2) not null default 0,
  start_usd numeric(14, 2) not null default 0
);
insert into public.app_money_settings default values;
alter table public.app_money_settings enable row level security;
revoke all on public.app_money_settings from public, anon, authenticated;
grant select on public.app_money_settings to authenticated;
grant update (rate, start_pkr, start_usd) on public.app_money_settings to authenticated;
create policy "money settings read" on public.app_money_settings
  for select to authenticated using ((select private.can_see('finances')));
create policy "money settings change" on public.app_money_settings
  for update to authenticated
  using ((select private.can_change('finances')))
  with check ((select private.can_change('finances')));

-- Added up by kind and currency, because the API returns 1000 rows at most.
-- Nothing for a day means no limit. in_range is false for money outside the picked days.
create function public.app_money_sums(first_day date, last_day date, tag text default null)
returns table (kind text, currency text, in_range boolean, total numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  select m.kind, m.currency,
    (first_day is null or m.day >= first_day) and (last_day is null or m.day <= last_day),
    sum(m.amount)
  from public.app_money m
  where app_money_sums.tag is null or app_money_sums.tag = any (m.tags)
  group by 1, 2, 3
$$;

-- Tags people made themselves. Every project is a tag too, by its name.
alter policy "company tags read" on public.app_company_tags
  using ((select private.can_see('documents')) or (select private.can_see('finances')));
alter policy "company tags add" on public.app_company_tags
  with check ((select private.can_change('documents')) or (select private.can_change('finances')));
alter policy "company tags delete" on public.app_company_tags
  using ((select private.can_change('documents')) or (select private.can_change('finances')));

-- Takes the tag off documents and money too. Those stay.
create or replace function public.app_company_tag_delete(tag text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not ((select private.can_change('documents')) or (select private.can_change('finances'))) then
    raise exception 'You cannot change this.' using errcode = '42501';
  end if;
  update public.app_company_documents d
  set tags = array_remove(d.tags, tag) where tag = any (d.tags);
  update public.app_money m
  set tags = array_remove(m.tags, tag) where tag = any (m.tags);
  delete from public.app_company_tags t where t.name = tag;
end;
$$;

create function private.project_tag(name text)
returns text
language sql
immutable
set search_path = ''
as $$ select btrim(left(btrim(name), 40)) $$;

-- A renamed project keeps its tag everywhere. The tag of a deleted one stays where it is used.
create function private.app_project_tag_follows()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  old_tag text := private.project_tag(old.name);
  new_tag text;
begin
  if tg_op = 'DELETE' then
    insert into public.app_company_tags (name)
    select old_tag
    where exists (select 1 from public.app_company_documents d where old_tag = any (d.tags))
      or exists (select 1 from public.app_money m where old_tag = any (m.tags))
    on conflict do nothing;
    return null;
  end if;
  new_tag := private.project_tag(new.name);
  if new_tag = old_tag then
    return null;
  end if;
  update public.app_company_documents d
  set tags = array_replace(d.tags, old_tag, new_tag) where old_tag = any (d.tags);
  update public.app_money m
  set tags = array_replace(m.tags, old_tag, new_tag) where old_tag = any (m.tags);
  if exists (select 1 from public.app_confidential c where old_tag = any (c.tags)) then
    insert into public.app_confidential_tags (name) values (new_tag) on conflict do nothing;
    update public.app_confidential c
    set tags = array_replace(c.tags, old_tag, new_tag) where old_tag = any (c.tags);
  end if;
  delete from public.app_confidential_tags t where t.name = old_tag;
  return null;
end;
$$;
create trigger app_project_tag_follows
  after update of name or delete on public.app_work_projects
  for each row execute function private.app_project_tag_follows();

create function public.app_project_tags()
returns setof text
language sql
stable
security definer
set search_path = ''
as $$
  select t.name from (
    select distinct private.project_tag(p.name) as name from public.app_work_projects p
  ) t
  where (select private.can_see('documents')) or (select private.can_see('finances'))
  order by lower(t.name)
$$;

revoke all on function
  public.app_money_sums(date, date, text),
  private.app_project_tag_follows(),
  private.project_tag(text),
  public.app_project_tags()
from public, anon, authenticated;
grant execute on function
  public.app_money_sums(date, date, text),
  public.app_project_tags()
to authenticated;
