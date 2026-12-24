-- Planning, Finances, Portfolio and Documents (24 Dec 2026).
-- The Super Admin has all four. Anyone else needs the tab from Team, like every other tab.

-- Planning ------------------------------------------------------------------------

create table public.app_plan_cards (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) between 1 and 500),
  -- The Monday of its week. Empty is an idea for some week later.
  week date check (extract(isodow from week) = 1),
  position double precision not null default 0,
  created_by uuid default auth.uid() references public.app_profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index app_plan_cards_week_idx on public.app_plan_cards (week, position);

alter table public.app_plan_cards enable row level security;
revoke all on public.app_plan_cards from public, anon, authenticated;
grant select, delete on public.app_plan_cards to authenticated;
grant insert (id, title, week, position) on public.app_plan_cards to authenticated;
grant update (title, week, position) on public.app_plan_cards to authenticated;
create policy "plan cards read" on public.app_plan_cards
  for select to authenticated using ((select private.can_see('planning')));
create policy "plan cards add" on public.app_plan_cards
  for insert to authenticated with check ((select private.can_change('planning')));
create policy "plan cards change" on public.app_plan_cards
  for update to authenticated
  using ((select private.can_change('planning')))
  with check ((select private.can_change('planning')));
create policy "plan cards delete" on public.app_plan_cards
  for delete to authenticated using ((select private.can_change('planning')));

-- Finances ------------------------------------------------------------------------

create table public.app_money (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('income', 'expense', 'pending')),
  title text not null check (length(btrim(title)) between 1 and 200),
  -- Whole rupees.
  amount bigint not null check (amount between 1 and 1000000000000),
  day date not null,
  created_by uuid default auth.uid() references public.app_profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index app_money_kind_day_idx on public.app_money (kind, day desc);

alter table public.app_money enable row level security;
revoke all on public.app_money from public, anon, authenticated;
grant select, delete on public.app_money to authenticated;
grant insert (kind, title, amount, day) on public.app_money to authenticated;
grant update (kind, title, amount, day) on public.app_money to authenticated;
create policy "money read" on public.app_money
  for select to authenticated using ((select private.can_see('finances')));
create policy "money add" on public.app_money
  for insert to authenticated with check ((select private.can_change('finances')));
create policy "money change" on public.app_money
  for update to authenticated
  using ((select private.can_change('finances')))
  with check ((select private.can_change('finances')));
create policy "money delete" on public.app_money
  for delete to authenticated using ((select private.can_change('finances')));

-- Added up here, because the API returns 1000 rows at most.
create or replace function public.app_money_totals(month date)
returns table (balance bigint, pending bigint, earned bigint, spent bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    (coalesce(sum(m.amount) filter (where m.kind = 'income'), 0)
      - coalesce(sum(m.amount) filter (where m.kind = 'expense'), 0))::bigint,
    coalesce(sum(m.amount) filter (where m.kind = 'pending'), 0)::bigint,
    coalesce(sum(m.amount) filter (where m.kind = 'income'
      and date_trunc('month', m.day) = date_trunc('month', app_money_totals.month)), 0)::bigint,
    coalesce(sum(m.amount) filter (where m.kind = 'expense'
      and date_trunc('month', m.day) = date_trunc('month', app_money_totals.month)), 0)::bigint
  from public.app_money m
$$;

revoke all on function public.app_money_totals(date) from public, anon;
grant execute on function public.app_money_totals(date) to authenticated;

-- Portfolio -----------------------------------------------------------------------

create table public.app_portfolio (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 120),
  live_url text not null default '' check (length(live_url) <= 2000),
  repo_url text not null default '' check (length(repo_url) <= 2000),
  notes text not null default '' check (length(notes) <= 10000),
  -- The demo login, encrypted. Only app_portfolio_login_save writes this.
  login_id uuid,
  created_by uuid default auth.uid() references public.app_profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.app_portfolio_shots (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.app_portfolio(id) on delete cascade,
  path text not null unique check (path like 'portfolio/%'),
  name text not null check (length(name) between 1 and 200),
  type text not null default '',
  size bigint not null default 0,
  width integer,
  height integer,
  created_at timestamptz not null default clock_timestamp()
);
create index app_portfolio_shots_item_idx on public.app_portfolio_shots (item_id, created_at);

alter table public.app_portfolio enable row level security;
alter table public.app_portfolio_shots enable row level security;
revoke all on public.app_portfolio, public.app_portfolio_shots from public, anon, authenticated;
grant select, delete on public.app_portfolio, public.app_portfolio_shots to authenticated;
grant insert (name, live_url, repo_url, notes) on public.app_portfolio to authenticated;
grant update (name, live_url, repo_url, notes) on public.app_portfolio to authenticated;
grant insert (item_id, path, name, type, size, width, height)
  on public.app_portfolio_shots to authenticated;

create policy "portfolio read" on public.app_portfolio
  for select to authenticated using ((select private.can_see('portfolio')));
create policy "portfolio add" on public.app_portfolio
  for insert to authenticated with check ((select private.can_change('portfolio')));
create policy "portfolio change" on public.app_portfolio
  for update to authenticated
  using ((select private.can_change('portfolio')))
  with check ((select private.can_change('portfolio')));
create policy "portfolio delete" on public.app_portfolio
  for delete to authenticated using ((select private.can_change('portfolio')));
create policy "portfolio shots read" on public.app_portfolio_shots
  for select to authenticated using ((select private.can_see('portfolio')));
create policy "portfolio shots add" on public.app_portfolio_shots
  for insert to authenticated with check ((select private.can_change('portfolio')));
create policy "portfolio shots delete" on public.app_portfolio_shots
  for delete to authenticated using ((select private.can_change('portfolio')));

create or replace function public.app_portfolio_login(target uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (select private.can_see('portfolio')) then
    raise exception 'You cannot open this.' using errcode = '42501';
  end if;
  return (
    select d.decrypted_secret
    from public.app_portfolio p
    join vault.decrypted_secrets d on d.id = p.login_id
    where p.id = target
  );
end;
$$;

-- Empty text removes the login.
create or replace function public.app_portfolio_login_save(target uuid, login text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  clean text := btrim(coalesce(login, ''), E' \t\r\n');
  saved uuid;
begin
  if not (select private.can_change('portfolio')) then
    raise exception 'You cannot change this.' using errcode = '42501';
  end if;
  if length(clean) > 5000 then
    raise exception 'That login is too long.' using errcode = 'P0001';
  end if;
  select p.login_id into saved from public.app_portfolio p where p.id = target for update;
  if not found then
    raise exception 'That project was not found.' using errcode = 'P0001';
  end if;

  if clean = '' then
    update public.app_portfolio p set login_id = null where p.id = target;
    delete from vault.secrets v where v.id = saved;
  elsif saved is null then
    update public.app_portfolio p
    set login_id = vault.create_secret(clean, null, 'app_portfolio')
    where p.id = target;
  else
    perform vault.update_secret(saved, clean, null, 'app_portfolio');
  end if;
end;
$$;

create or replace function private.app_portfolio_login_gone()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from vault.secrets v where v.id = old.login_id;
  return old;
end;
$$;

create trigger app_portfolio_login_gone
  after delete on public.app_portfolio
  for each row when (old.login_id is not null)
  execute function private.app_portfolio_login_gone();

revoke all on function public.app_portfolio_login(uuid) from public, anon;
revoke all on function public.app_portfolio_login_save(uuid, text) from public, anon;
revoke all on function private.app_portfolio_login_gone() from public, anon, authenticated;
grant execute on function public.app_portfolio_login(uuid) to authenticated;
grant execute on function public.app_portfolio_login_save(uuid, text) to authenticated;

-- Documents -----------------------------------------------------------------------
-- app_documents is taken: it holds the employee files.

create table public.app_company_tags (
  name text primary key check (name = btrim(name) and length(name) between 1 and 40),
  created_at timestamptz not null default clock_timestamp()
);
create unique index app_company_tags_name_idx on public.app_company_tags (lower(name));

insert into public.app_company_tags (name, created_at)
select t.name, now() + t.place * interval '1 millisecond'
from unnest(array['Employee', 'Client', 'Legal', 'Bank']) with ordinality as t(name, place);

create table public.app_company_documents (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) between 1 and 200),
  tags text[] not null default '{}',
  path text not null unique check (path like 'documents/%'),
  name text not null check (length(name) between 1 and 200),
  type text not null default '',
  size bigint not null default 0,
  created_by uuid default auth.uid() references public.app_profiles(id) on delete set null,
  created_at timestamptz not null default clock_timestamp()
);
create index app_company_documents_new_idx on public.app_company_documents (created_at desc);

alter table public.app_company_tags enable row level security;
alter table public.app_company_documents enable row level security;
revoke all on public.app_company_tags, public.app_company_documents from public, anon, authenticated;
grant select, delete on public.app_company_tags, public.app_company_documents to authenticated;
grant insert (name) on public.app_company_tags to authenticated;
grant insert (title, tags, path, name, type, size) on public.app_company_documents to authenticated;
grant update (title, tags) on public.app_company_documents to authenticated;

create policy "company tags read" on public.app_company_tags
  for select to authenticated using ((select private.can_see('documents')));
create policy "company tags add" on public.app_company_tags
  for insert to authenticated with check ((select private.can_change('documents')));
create policy "company tags delete" on public.app_company_tags
  for delete to authenticated using ((select private.can_change('documents')));
create policy "company documents read" on public.app_company_documents
  for select to authenticated using ((select private.can_see('documents')));
create policy "company documents add" on public.app_company_documents
  for insert to authenticated with check ((select private.can_change('documents')));
create policy "company documents change" on public.app_company_documents
  for update to authenticated
  using ((select private.can_change('documents')))
  with check ((select private.can_change('documents')));
create policy "company documents delete" on public.app_company_documents
  for delete to authenticated using ((select private.can_change('documents')));

-- Takes the tag off its documents too. The documents stay.
create or replace function public.app_company_tag_delete(tag text)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if not (select private.can_change('documents')) then
    raise exception 'You cannot change this.' using errcode = '42501';
  end if;
  update public.app_company_documents d
  set tags = array_remove(d.tags, tag)
  where tag = any(d.tags);
  delete from public.app_company_tags t where t.name = tag;
end;
$$;

revoke all on function public.app_company_tag_delete(text) from public, anon;
grant execute on function public.app_company_tag_delete(text) to authenticated;

-- Files ---------------------------------------------------------------------------
-- portfolio/<account>/<file> and documents/<account>/<file>. The folder is the tab's key.

insert into storage.buckets (id, name, public, file_size_limit)
values ('app-company-files', 'app-company-files', false, 52428800)
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit;

create policy "company_files_select" on storage.objects for select to authenticated
  using (
    bucket_id = 'app-company-files'
    and (string_to_array(name, '/'))[1] in ('portfolio', 'documents')
    and private.can_see((string_to_array(name, '/'))[1])
  );

create policy "company_files_insert" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'app-company-files'
    and (string_to_array(name, '/'))[1] in ('portfolio', 'documents')
    and (string_to_array(name, '/'))[2] = (select auth.uid())::text
    and private.can_change((string_to_array(name, '/'))[1])
  );
