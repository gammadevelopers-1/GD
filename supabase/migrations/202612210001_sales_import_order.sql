-- Rows of one CSV import were saved at the same moment, so the list showed them in random order.
-- Each import now keeps its start time and the row number from the file, and the list sorts by them.

alter table public.app_sales_people
  add column if not exists imported_at timestamptz,
  add column if not exists import_row integer check (import_row > 0);

create or replace function public.app_sales_leads(
  filters jsonb default '{}'::jsonb, sort text default 'newest', skip integer default 0, take integer default 50
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform private.require_sales();
  perform private.sales_wake();
  return jsonb_build_object(
    'total', (select count(*) from public.app_sales_people p where private.sales_matches(p, filters) and private.sales_shown(p, filters)),
    'dormant', case when filters ? 'stage' or filters ? 'search' then 0 else (
      select count(*) from public.app_sales_people p
      where private.sales_matches(p, filters || '{"stage": "dormant"}'::jsonb)
    ) end,
    'rows', coalesce((
      select jsonb_agg(private.sales_person_json(p) order by hit.place)
      from (
        select p.*, row_number() over (order by
          p.starred_at is null,
          case when sort = 'name' then lower(p.full_name) end,
          case when sort = 'company' then lower(p.company) end,
          case when sort = 'stage' then private.sales_rank(p.stage) end desc,
          case when sort = 'moved' then p.stage_at end desc,
          coalesce(p.imported_at, p.created_at) desc, p.import_row, p.created_at desc, p.id
        ) as place
        from public.app_sales_people p
        where private.sales_matches(p, filters) and private.sales_shown(p, filters)
        order by place
        offset greatest(skip, 0) limit least(greatest(take, 1), 1000)
      ) hit
      join public.app_sales_people p on p.id = hit.id
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.app_sales_import(batch uuid, file_name text, defaults jsonb, people jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  lead_owner uuid := coalesce(nullif(defaults ->> 'ownerId', '')::uuid, me);
  started timestamptz;
  added_now integer;
  updated_now integer;
  given integer := jsonb_array_length(people);
begin
  perform private.require_sales('setup');
  if given > 1000 then raise exception 'Too many rows in one go.' using errcode = 'P0001'; end if;
  if not private.in_sales(lead_owner) then lead_owner := me; end if;

  insert into public.app_sales_imports (id, file_name, created_by)
  values (batch, left(file_name, 200), me)
  on conflict (id) do nothing;
  -- A big file comes in several parts, every part uses the time the first one started.
  select i.created_at into started from public.app_sales_imports i where i.id = batch;

  with given_rows as (
    select r, case when r ->> 'line' ~ '^[0-9]{1,7}$' and (r ->> 'line')::integer > 0
      then (r ->> 'line')::integer end as line
    from jsonb_array_elements(people) r
  ), rows as (
    select distinct on (private.linkedin_key(r ->> 'linkedinUrl')) r, line
    from given_rows
    where private.linkedin_key(r ->> 'linkedinUrl') is not null
      and coalesce(r ->> 'update', '') <> 'true'
      and not exists (
        select 1 from public.app_sales_people q
        where q.archived_at is null and q.linkedin_id = private.sales_linkedin_id(r ->> 'linkedinId')
      )
    order by private.linkedin_key(r ->> 'linkedinUrl'), line
  ), saved as (
    insert into public.app_sales_people as p (
      full_name, linkedin_url, company, role_kind, job_title, email, phone, location, background,
      company_linkedin_url, company_website, linkedin_id,
      profile_id, campaign_id, owner_id, import_id, created_by, imported_at, import_row
    )
    select
      left(btrim(r ->> 'fullName'), 160), r ->> 'linkedinUrl',
      left(coalesce(r ->> 'company', ''), 200), nullif(r ->> 'roleKind', ''),
      left(coalesce(r ->> 'jobTitle', ''), 200), nullif(r ->> 'email', ''),
      left(nullif(r ->> 'phone', ''), 40), left(coalesce(r ->> 'location', ''), 200),
      left(coalesce(r ->> 'background', ''), 8000),
      left(coalesce(r ->> 'companyLinkedinUrl', ''), 500), left(coalesce(r ->> 'companyWebsite', ''), 500),
      private.sales_linkedin_id(r ->> 'linkedinId'),
      nullif(defaults ->> 'profileId', '')::uuid, nullif(defaults ->> 'campaignId', '')::uuid,
      lead_owner, batch, me, started, line
    from rows
    on conflict (linkedin_key) do update
      set archived_at = null, stage = 'sourced', import_id = excluded.import_id,
        linkedin_id = coalesce(excluded.linkedin_id, p.linkedin_id),
        imported_at = excluded.imported_at, import_row = excluded.import_row
      where p.archived_at is not null
    returning p.id
  ), logged as (
    insert into public.app_sales_events (person_id, kind, title, actor_id)
    select saved.id, 'added', 'Imported from CSV', me from saved
    returning 1
  )
  select count(*) into added_now from logged;

  with given_rows as (
    select r, case when r ->> 'line' ~ '^[0-9]{1,7}$' and (r ->> 'line')::integer > 0
      then (r ->> 'line')::integer end as line
    from jsonb_array_elements(people) r
  ), picked as (
    select distinct on (private.linkedin_key(r ->> 'linkedinUrl')) r, line
    from given_rows
    where private.linkedin_key(r ->> 'linkedinUrl') is not null
      and r ->> 'update' = 'true'
    order by private.linkedin_key(r ->> 'linkedinUrl'), line
  ), changed as (
    update public.app_sales_people p set
      full_name = coalesce(nullif(left(btrim(coalesce(r ->> 'fullName', '')), 160), ''), p.full_name),
      company = coalesce(nullif(left(btrim(coalesce(r ->> 'company', '')), 200), ''), p.company),
      role_kind = coalesce(nullif(r ->> 'roleKind', ''), p.role_kind),
      job_title = coalesce(nullif(left(btrim(coalesce(r ->> 'jobTitle', '')), 200), ''), p.job_title),
      email = coalesce(nullif(r ->> 'email', ''), p.email),
      phone = coalesce(left(nullif(r ->> 'phone', ''), 40), p.phone),
      location = coalesce(nullif(left(btrim(coalesce(r ->> 'location', '')), 200), ''), p.location),
      background = coalesce(nullif(left(coalesce(r ->> 'background', ''), 8000), ''), p.background),
      company_linkedin_url = coalesce(nullif(left(btrim(coalesce(r ->> 'companyLinkedinUrl', '')), 500), ''), p.company_linkedin_url),
      company_website = coalesce(nullif(left(btrim(coalesce(r ->> 'companyWebsite', '')), 500), ''), p.company_website),
      profile_id = coalesce(nullif(defaults ->> 'profileId', '')::uuid, p.profile_id),
      campaign_id = coalesce(nullif(defaults ->> 'campaignId', '')::uuid, p.campaign_id),
      linkedin_id = coalesce(p.linkedin_id, private.sales_linkedin_id(r ->> 'linkedinId')),
      imported_at = started,
      import_row = picked.line,
      updated_at = now()
    from picked
    where (p.linkedin_key = private.linkedin_key(picked.r ->> 'linkedinUrl')
        or p.linkedin_id = private.sales_linkedin_id(picked.r ->> 'linkedinId'))
      and p.archived_at is null
    returning p.id
  ), logged as (
    insert into public.app_sales_events (person_id, kind, title, actor_id)
    select changed.id, 'context', 'Updated from CSV', me from changed
    returning 1
  )
  select count(*) into updated_now from logged;

  update public.app_sales_imports i
  set added = i.added + added_now, skipped = i.skipped + given - added_now - updated_now
  where i.id = batch;
  return jsonb_build_object('added', added_now, 'updated', updated_now, 'skipped', given - added_now - updated_now);
end;
$$;
