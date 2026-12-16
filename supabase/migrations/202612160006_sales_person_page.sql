-- Sales: the person page keeps the company LinkedIn, the company website
-- and notes from chats before the call. Imports fill the two links.

alter table public.app_sales_people
  add column if not exists company_linkedin_url text not null default ''
    check (char_length(company_linkedin_url) <= 500),
  add column if not exists company_website text not null default ''
    check (char_length(company_website) <= 500),
  add column if not exists call_prep text not null default ''
    check (char_length(call_prep) <= 8000);

create or replace function private.sales_person_json(p public.app_sales_people)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select private.sales_card(p) || jsonb_build_object(
    'chatUrl', p.chat_url, 'email', p.email, 'phone', p.phone, 'location', p.location,
    'timezone', p.timezone, 'background', p.background, 'reason', p.reason,
    'replySummary', p.reply_summary, 'offered', p.offered,
    'companyLinkedinUrl', p.company_linkedin_url, 'companyWebsite', p.company_website,
    'callPrep', p.call_prep,
    'profileId', p.profile_id, 'campaignId', p.campaign_id, 'ownerId', p.owner_id,
    'lastMessageOn', p.last_message_on, 'proposalSentOn', p.proposal_sent_on,
    'wonOn', p.won_on, 'lostOn', p.lost_on, 'missing', private.sales_missing(p)
  );
$$;

create or replace function private.sales_context(p public.app_sales_people)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'fullName', p.full_name, 'linkedinUrl', p.linkedin_url, 'chatUrl', p.chat_url,
    'company', p.company, 'roleKind', p.role_kind, 'jobTitle', p.job_title,
    'background', p.background, 'reason', p.reason,
    'replySummary', p.reply_summary, 'offered', p.offered,
    'companyLinkedinUrl', p.company_linkedin_url, 'companyWebsite', p.company_website,
    'callPrep', p.call_prep
  );
$$;

create or replace function private.sales_save_person(target uuid, payload jsonb)
returns public.app_sales_people
language plpgsql
set search_path = ''
as $$
declare
  saved public.app_sales_people;
  twin uuid;
  key text := private.linkedin_key(payload ->> 'linkedinUrl');
begin
  if key is not null then
    select p.id into twin from public.app_sales_people p
    where p.linkedin_key = key and p.id is distinct from target and p.archived_at is null;
    if twin is not null then
      raise exception 'person_exists:%', twin using errcode = 'P0001';
    end if;
  end if;

  if target is null then
    select p.id into target from public.app_sales_people p where p.linkedin_key = key and p.archived_at is not null;
    if target is not null then
      update public.app_sales_people set archived_at = null, stage = 'sourced' where id = target;
    else
      insert into public.app_sales_people (full_name, linkedin_url, owner_id, created_by)
      values (btrim(payload ->> 'fullName'), payload ->> 'linkedinUrl', (select auth.uid()), (select auth.uid()))
      returning id into target;
    end if;
    perform private.sales_log(target, 'added', 'Added by ' || private.actor_name());
  end if;

  update public.app_sales_people p
  set full_name = case when payload ? 'fullName' then btrim(payload ->> 'fullName') else p.full_name end,
      linkedin_url = case when payload ? 'linkedinUrl' then payload ->> 'linkedinUrl' else p.linkedin_url end,
      chat_url = case when payload ? 'chatUrl' then nullif(payload ->> 'chatUrl', '') else p.chat_url end,
      company = case when payload ? 'company' then btrim(payload ->> 'company') else p.company end,
      role_kind = case when payload ? 'roleKind' then nullif(payload ->> 'roleKind', '') else p.role_kind end,
      job_title = case when payload ? 'jobTitle' then btrim(payload ->> 'jobTitle') else p.job_title end,
      email = case when payload ? 'email' then lower(nullif(btrim(payload ->> 'email'), '')) else p.email end,
      phone = case when payload ? 'phone' then nullif(btrim(payload ->> 'phone'), '') else p.phone end,
      location = case when payload ? 'location' then btrim(payload ->> 'location') else p.location end,
      timezone = case when payload ? 'timezone' then nullif(payload ->> 'timezone', '') else p.timezone end,
      background = case when payload ? 'background' then btrim(payload ->> 'background') else p.background end,
      reason = case when payload ? 'reason' then btrim(payload ->> 'reason') else p.reason end,
      reply_summary = case when payload ? 'replySummary' then btrim(payload ->> 'replySummary') else p.reply_summary end,
      offered = case when payload ? 'offered' then btrim(payload ->> 'offered') else p.offered end,
      company_linkedin_url = case when payload ? 'companyLinkedinUrl' then left(btrim(payload ->> 'companyLinkedinUrl'), 500) else p.company_linkedin_url end,
      company_website = case when payload ? 'companyWebsite' then left(btrim(payload ->> 'companyWebsite'), 500) else p.company_website end,
      call_prep = case when payload ? 'callPrep' then left(btrim(payload ->> 'callPrep'), 8000) else p.call_prep end,
      profile_id = case when payload ? 'profileId' then nullif(payload ->> 'profileId', '')::uuid else p.profile_id end,
      campaign_id = case when payload ? 'campaignId' then nullif(payload ->> 'campaignId', '')::uuid else p.campaign_id end
  where p.id = target and p.archived_at is null
  returning * into saved;

  if saved.id is null then
    raise exception 'This person is no longer here.' using errcode = 'P0001';
  end if;
  return saved;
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
      company_linkedin_url, company_website,
      profile_id, campaign_id, owner_id, import_id, created_by
    )
    select
      left(btrim(r ->> 'fullName'), 160), r ->> 'linkedinUrl',
      left(coalesce(r ->> 'company', ''), 200), nullif(r ->> 'roleKind', ''),
      left(coalesce(r ->> 'jobTitle', ''), 200), nullif(r ->> 'email', ''),
      left(nullif(r ->> 'phone', ''), 40), left(coalesce(r ->> 'location', ''), 200),
      left(coalesce(r ->> 'background', ''), 8000),
      left(coalesce(r ->> 'companyLinkedinUrl', ''), 500), left(coalesce(r ->> 'companyWebsite', ''), 500),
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
      company_linkedin_url = coalesce(nullif(left(btrim(coalesce(r ->> 'companyLinkedinUrl', '')), 500), ''), p.company_linkedin_url),
      company_website = coalesce(nullif(left(btrim(coalesce(r ->> 'companyWebsite', '')), 500), ''), p.company_website),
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

create or replace function public.app_sales_save_person(target uuid, payload jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  before public.app_sales_people;
  saved public.app_sales_people;
  latest bigint;
begin
  perform private.require_sales();
  select * into before from public.app_sales_people p where p.id = target for update;
  saved := private.sales_save_person(target, payload);
  if target is not null and private.sales_context(before) is distinct from private.sales_context(saved) then
    select max(e.id) into latest from public.app_sales_events e where e.person_id = saved.id;
    update public.app_sales_events e set created_at = now()
    where e.id = latest
      and e.kind = 'context'
      and e.actor_id is not distinct from (select auth.uid())
      and e.created_at > now() - interval '15 minutes';
    if not found then
      perform private.sales_log(saved.id, 'context', 'Context updated');
    end if;
  end if;
  return saved.id;
end;
$$;
