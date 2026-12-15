-- Sales: no field is required. A lead can be saved without a name or a
-- LinkedIn link, and a call can be booked without the context filled in.

-- Drop every check on the name and the LinkedIn link, then keep only a length cap.
do $$
declare
  c record;
begin
  for c in
    select distinct con.conname
    from pg_constraint con
    join pg_attribute a on a.attrelid = con.conrelid and a.attnum = any (con.conkey)
    where con.conrelid = 'public.app_sales_people'::regclass
      and con.contype = 'c'
      and a.attname in ('full_name', 'linkedin_url')
  loop
    execute format('alter table public.app_sales_people drop constraint %I', c.conname);
  end loop;
end $$;

-- Empty stays '' so the pages never get a null. An empty link gives a null key,
-- so many leads without a link do not clash on the unique key.
alter table public.app_sales_people
  alter column full_name set default '',
  alter column linkedin_url set default '',
  alter column linkedin_key drop not null,
  add constraint app_sales_people_full_name_length check (char_length(full_name) <= 160),
  add constraint app_sales_people_linkedin_url_length check (char_length(linkedin_url) <= 500);

-- Booking no longer waits for company, role, background or reason.
create or replace function private.sales_missing(p public.app_sales_people)
returns text
language sql
stable
set search_path = ''
as $$
  select null::text;
$$;

-- Same as before, but a lead without a link still shows up in search.
create or replace function private.sales_matches(p public.app_sales_people, f jsonb)
returns boolean
language sql
stable
set search_path = ''
as $$
  select p.archived_at is null
    and (f ->> 'profile' is null or p.profile_id = (f ->> 'profile')::uuid)
    and (f ->> 'campaign' is null or p.campaign_id = (f ->> 'campaign')::uuid)
    and (f ->> 'owner' is null or p.owner_id = (f ->> 'owner')::uuid)
    and (f ->> 'temperature' is null or p.temperature = f ->> 'temperature')
    and (f ->> 'stage' is null or p.stage = f ->> 'stage')
    and (f ->> 'overdue' is null or coalesce(private.sales_overdue(p), false))
    and (f ->> 'search' is null or
      (p.full_name || ' ' || p.company || ' ' || coalesce(p.linkedin_key, '') || ' ' || p.job_title)
        ilike '%' || replace(replace(replace(f ->> 'search', '\', '\\'), '%', '\%'), '_', '\_') || '%');
$$;
