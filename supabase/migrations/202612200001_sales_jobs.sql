-- Remote jobs from the open job boards. The site collects them every hour, everyone in Sales can read them.

create table if not exists public.app_sales_job_sources (
  source text primary key,
  gap_minutes integer not null check (gap_minutes > 0),
  -- Each run uses up paid searches, so Check now does not run it early.
  metered boolean not null default false,
  started_at timestamptz,
  ok_at timestamptz,
  -- The newest job already read, so the next run stops there.
  seen_to timestamptz,
  problem text
);

insert into public.app_sales_job_sources (source, gap_minutes, metered)
values
  ('himalayas', 50, false), ('weworkremotely', 350, false), ('jobspresso', 50, false), ('ycombinator', 350, false),
  ('linkedin', 1430, true), ('indeed', 1430, true), ('wellfound', 1430, true)
on conflict (source) do nothing;

create table if not exists public.app_sales_jobs (
  id uuid primary key default gen_random_uuid(),
  source text not null references public.app_sales_job_sources(source),
  source_id text not null check (char_length(source_id) between 1 and 600),
  title text not null check (char_length(title) between 1 and 300),
  company text not null default '' check (char_length(company) <= 200),
  url text not null check (url like 'https://%' and char_length(url) <= 1000),
  place text not null default '' check (char_length(place) <= 200),
  regions text[] not null check (cardinality(regions) > 0 and regions <@ array['us', 'uk', 'eu', 'world']),
  kind text not null check (kind in ('full', 'front', 'back', 'mobile', 'ai', 'devops', 'qa', 'design', 'software')),
  pay text not null default '' check (char_length(pay) <= 80),
  -- The same job on two boards is listed once.
  twin text generated always as (lower(regexp_replace(company || title, '[^[:alnum:]]', '', 'g'))) stored,
  posted_at timestamptz not null,
  expires_at timestamptz not null,
  checked_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (source, source_id)
);

create index if not exists app_sales_jobs_posted_idx on public.app_sales_jobs (posted_at desc);

alter table public.app_sales_job_sources enable row level security;
alter table public.app_sales_jobs enable row level security;
revoke all on table public.app_sales_job_sources from public, anon, authenticated, service_role;
revoke all on table public.app_sales_jobs from public, anon, authenticated, service_role;

-- Picks the boards whose turn it is and marks them in one statement, so two runs never read the same board.
-- A run that failed may try again after 10 minutes, a metered one only by hand.
create or replace function public.app_sales_jobs_due(by_hand boolean default false, skip text[] default '{}')
returns jsonb
language sql
security definer
set search_path = ''
as $$
  with taken as (
    update public.app_sales_job_sources s set started_at = now()
    where s.source <> all(skip)
      and (s.started_at is null or s.started_at <= now() - make_interval(mins =>
        case
          when s.ok_at is null or s.ok_at < s.started_at then case when s.metered and not by_hand then s.gap_minutes else 10 end
          when by_hand and not s.metered then 10
          else s.gap_minutes
        end))
    returning s.source, s.seen_to
  )
  select coalesce(jsonb_agg(jsonb_build_object('source', t.source, 'seenTo', t.seen_to)), '[]'::jsonb) from taken t;
$$;

create or replace function public.app_sales_jobs_save(board text, jobs jsonb, seen_to timestamptz default null, problem text default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  added integer;
begin
  with saved as (
    insert into public.app_sales_jobs as j
      (source, source_id, title, company, url, place, regions, kind, pay, posted_at, expires_at)
    select distinct on (x."sourceId")
      board, x."sourceId", x.title, x.company, x.url, x.place, x.regions, x.kind, x.pay, x."postedAt", x."expiresAt"
    from jsonb_to_recordset(app_sales_jobs_save.jobs) as x(
      "sourceId" text, title text, company text, url text, place text, regions text[], kind text, pay text,
      "postedAt" timestamptz, "expiresAt" timestamptz)
    where x."expiresAt" > now()
    order by x."sourceId", x."postedAt" desc
    on conflict (source, source_id) do update
    set title = excluded.title, company = excluded.company, url = excluded.url, place = excluded.place,
        regions = excluded.regions, kind = excluded.kind, pay = excluded.pay,
        -- Some jobs come without a date and get today's, so the first one stays.
        posted_at = least(j.posted_at, excluded.posted_at), expires_at = excluded.expires_at, checked_at = now()
    returning (j.xmax = 0) as is_new
  )
  select count(*) filter (where s.is_new) into added from saved s;

  update public.app_sales_job_sources s
  set ok_at = case when app_sales_jobs_save.problem is null then clock_timestamp() else s.ok_at end,
      seen_to = greatest(s.seen_to, app_sales_jobs_save.seen_to),
      problem = left(app_sales_jobs_save.problem, 300)
  where s.source = board;

  delete from public.app_sales_jobs j where j.expires_at <= now();
  return added;
end;
$$;

-- Jobs can close early, so each run asks Himalayas about the ones not checked for the longest time.
create or replace function public.app_sales_jobs_to_check(take integer default 30)
returns jsonb
language sql
security definer
set search_path = ''
as $$
  with taken as (
    update public.app_sales_jobs j set checked_at = now()
    where j.id in (
      select k.id from public.app_sales_jobs k
      where k.source = 'himalayas' and k.checked_at < now() - interval '12 hours'
      order by k.checked_at limit least(greatest(take, 0), 100)
    )
    returning j.id, j.source_id
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'sourceId', t.source_id)), '[]'::jsonb) from taken t;
$$;

create or replace function public.app_sales_jobs_closed(targets uuid[])
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.app_sales_jobs j where j.id = any(targets);
$$;

create or replace function public.app_sales_job_list(filters jsonb default '{}'::jsonb, skip integer default 0, take integer default 50)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_sales();
  return (
    with hits as (
      select distinct on (j.twin) j.*
      from public.app_sales_jobs j
      where j.expires_at > now()
        and (not filters ? 'region' or filters ->> 'region' = any(j.regions))
        and (not filters ? 'kind' or j.kind = filters ->> 'kind')
        and (not filters ? 'source' or j.source = filters ->> 'source')
        and (not filters ? 'search' or strpos(lower(j.title || ' ' || j.company), lower(filters ->> 'search')) > 0)
      order by j.twin, j.posted_at desc, j.id
    ), page as (
      select h.* from hits h
      order by h.posted_at desc, h.id
      offset greatest(skip, 0) limit least(greatest(take, 1), 200)
    )
    select jsonb_build_object(
      'total', (select count(*) from hits),
      'rows', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', p.id, 'source', p.source, 'title', p.title, 'company', p.company, 'url', p.url,
          'place', p.place, 'kind', p.kind, 'pay', p.pay, 'postedAt', p.posted_at
        ) order by p.posted_at desc, p.id)
        from page p
      ), '[]'::jsonb),
      'boards', (
        select jsonb_agg(jsonb_build_object('source', s.source, 'okAt', s.ok_at, 'problem', s.problem) order by s.source)
        from public.app_sales_job_sources s
      )
    )
  );
end;
$$;

revoke all on function public.app_sales_jobs_due(boolean, text[]) from public, anon, authenticated;
grant execute on function public.app_sales_jobs_due(boolean, text[]) to service_role;
revoke all on function public.app_sales_jobs_save(text, jsonb, timestamptz, text) from public, anon, authenticated;
grant execute on function public.app_sales_jobs_save(text, jsonb, timestamptz, text) to service_role;
revoke all on function public.app_sales_jobs_to_check(integer) from public, anon, authenticated;
grant execute on function public.app_sales_jobs_to_check(integer) to service_role;
revoke all on function public.app_sales_jobs_closed(uuid[]) from public, anon, authenticated;
grant execute on function public.app_sales_jobs_closed(uuid[]) to service_role;

revoke all on function public.app_sales_job_list(jsonb, integer, integer) from public, anon, service_role;
grant execute on function public.app_sales_job_list(jsonb, integer, integer) to authenticated;
