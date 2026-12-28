-- Portfolio keeps any file and any link, like Resources on a project (28 Dec 2026).

alter table public.app_portfolio
  add column links text not null default '' check (length(links) <= 20000),
  add column link_titles jsonb not null default '{}' check (jsonb_typeof(link_titles) = 'object');
grant insert (links, link_titles) on public.app_portfolio to authenticated;
grant update (links, link_titles) on public.app_portfolio to authenticated;

alter table public.app_portfolio_shots
  add column added_by uuid references public.app_profiles(id) on delete set null,
  add column added_by_name text not null default '';

create or replace function private.app_portfolio_file_by()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.added_by := (select auth.uid());
  new.added_by_name := coalesce(private.actor_name(), '');
  return new;
end;
$$;

revoke all on function private.app_portfolio_file_by() from public, anon, authenticated;
create trigger app_portfolio_file_by
  before insert on public.app_portfolio_shots
  for each row execute function private.app_portfolio_file_by();

-- Every amount in Finances needs a tag now, so there are two to start with.
insert into public.app_company_tags (name)
select t.name from unnest(array['Salaries', 'Operations']) as t(name)
where not exists (
  select 1 from public.app_company_tags have where lower(have.name) = lower(t.name)
);
