create or replace function public.app_sales_import_matches(urls text[])
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_sales('setup');
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'url', m.url, 'id', p.id, 'fullName', p.full_name, 'company', p.company,
      'campaign', c.name, 'stage', p.stage
    ) order by p.full_name)
    from (
      select distinct on (private.linkedin_key(u)) u as url
      from unnest(urls) u
      where private.linkedin_key(u) is not null
    ) m
    join public.app_sales_people p
      on p.linkedin_key = private.linkedin_key(m.url) and p.archived_at is null
    left join public.app_sales_campaigns c on c.id = p.campaign_id
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.app_sales_import_matches(text[]) from public, anon, service_role;
grant execute on function public.app_sales_import_matches(text[]) to authenticated;

create or replace function public.app_sales_import(batch uuid, file_name text, defaults jsonb, people jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  lead_owner uuid := coalesce(nullif(defaults ->> 'ownerId', '')::uuid, me);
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

  with rows as (
    select distinct on (private.linkedin_key(r ->> 'linkedinUrl')) r
    from jsonb_array_elements(people) r
    where private.linkedin_key(r ->> 'linkedinUrl') is not null
      and coalesce(r ->> 'update', '') <> 'true'
  ), saved as (
    insert into public.app_sales_people as p (
      full_name, linkedin_url, company, role_kind, job_title, email, phone, location, background,
      profile_id, campaign_id, owner_id, import_id, created_by
    )
    select
      left(btrim(r ->> 'fullName'), 160), r ->> 'linkedinUrl',
      left(coalesce(r ->> 'company', ''), 200), nullif(r ->> 'roleKind', ''),
      left(coalesce(r ->> 'jobTitle', ''), 200), nullif(r ->> 'email', ''),
      left(nullif(r ->> 'phone', ''), 40), left(coalesce(r ->> 'location', ''), 200),
      left(coalesce(r ->> 'background', ''), 8000),
      nullif(defaults ->> 'profileId', '')::uuid, nullif(defaults ->> 'campaignId', '')::uuid,
      lead_owner, batch, me
    from rows
    on conflict (linkedin_key) do update
      set archived_at = null, stage = 'sourced', import_id = excluded.import_id
      where p.archived_at is not null
    returning p.id
  ), logged as (
    insert into public.app_sales_events (person_id, kind, title, actor_id)
    select saved.id, 'added', 'Imported from CSV', me from saved
    returning 1
  )
  select count(*) into added_now from logged;

  with picked as (
    select distinct on (private.linkedin_key(r ->> 'linkedinUrl')) r
    from jsonb_array_elements(people) r
    where private.linkedin_key(r ->> 'linkedinUrl') is not null
      and r ->> 'update' = 'true'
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
      profile_id = coalesce(nullif(defaults ->> 'profileId', '')::uuid, p.profile_id),
      campaign_id = coalesce(nullif(defaults ->> 'campaignId', '')::uuid, p.campaign_id),
      updated_at = now()
    from picked
    where p.linkedin_key = private.linkedin_key(picked.r ->> 'linkedinUrl')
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
