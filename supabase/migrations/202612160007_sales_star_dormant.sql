-- Sales: a star keeps a lead at the top, Dormant hides a lead from the campaign list,
-- and the LinkedIn id from Waalaxy (salesNavigatorId) catches repeats that come with another link.

create or replace function private.sales_linkedin_id(value text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when btrim(value) ~ '^[A-Za-z0-9_-]{1,100}$' then btrim(value) end;
$$;

alter table public.app_sales_people
  drop constraint if exists app_sales_people_stage_check,
  add constraint app_sales_people_stage_check check (stage in (
    'sourced', 'request_sent', 'connected', 'messaged', 'replied',
    'meeting_booked', 'meeting_done', 'proposal_sent', 'won', 'lost', 'nurture', 'dormant'
  )),
  add column if not exists starred_at timestamptz,
  add column if not exists linkedin_id text check (linkedin_id ~ '^[A-Za-z0-9_-]{1,100}$');

create index if not exists app_sales_people_linkedin_id_idx
  on public.app_sales_people (linkedin_id) where linkedin_id is not null;

create or replace function private.sales_person_saving()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  new.linkedin_id := coalesce(new.linkedin_id, private.sales_linkedin_id(substring(new.linkedin_url from '/(?:in|sales/lead)/(ACw[A-Za-z0-9_-]+)')));
  if tg_op = 'INSERT' or new.stage is distinct from old.stage then
    if tg_op = 'UPDATE' then new.stage_at := now(); end if;
    new.furthest := greatest(new.furthest, private.sales_rank(new.stage), 1);
    if new.stage <> 'messaged' then new.next_message_on := null; end if;
    if new.stage <> 'nurture' then new.revisit_on := null; end if;
    if new.stage <> 'lost' then new.lost_reason := null; new.lost_on := null; end if;
  end if;
  return new;
end;
$$;

update public.app_sales_people
set linkedin_id = private.sales_linkedin_id(substring(linkedin_url from '/(?:in|sales/lead)/(ACw[A-Za-z0-9_-]+)'))
where linkedin_id is null and linkedin_url ~ '/(in|sales/lead)/ACw';

create or replace function private.sales_shown(p public.app_sales_people, filters jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p.stage <> 'dormant' or filters ? 'stage' or filters ? 'search';
$$;

create or replace function private.sales_move(target uuid, to_stage text, fields jsonb)
returns void
language plpgsql
set search_path = ''
as $$
declare
  p public.app_sales_people;
  today date := private.sales_today();
  given date := nullif(fields ->> 'date', '')::date;
begin
  select * into p from public.app_sales_people x where x.id = target and x.archived_at is null for update;
  if p.id is null then
    raise exception 'This person is no longer here.' using errcode = 'P0001';
  end if;
  if private.sales_rank(to_stage) = 0 and to_stage not in ('lost', 'nurture', 'dormant') then
    raise exception 'That stage does not exist.' using errcode = 'P0001';
  end if;
  if to_stage <> 'nurture' and given > today then
    raise exception 'Pick today or an earlier date.' using errcode = 'P0001';
  end if;

  if to_stage <> 'meeting_booked' and private.sales_rank(to_stage) < 7 and private.sales_upcoming(target) then
    raise exception 'A call is booked. Cancel it first.' using errcode = 'P0001';
  end if;

  if to_stage = 'request_sent' then
    p.request_sent_on := coalesce(given, p.request_sent_on, today);

  elsif to_stage = 'connected' then
    p.connected_on := coalesce(given, p.connected_on, today);

  elsif to_stage = 'messaged' then
    p.message_number := least(50, greatest(1, coalesce(nullif(fields ->> 'messageNumber', '')::integer, p.message_number)));
    p.last_message_on := coalesce(given, p.last_message_on, today);
    p.next_message_on := private.sales_next_message(p.last_message_on, p.message_number);

  elsif to_stage = 'replied' then
    p.reply_summary := left(coalesce(nullif(btrim(fields ->> 'replySummary'), ''), p.reply_summary, ''), 8000);
    p.replied_on := coalesce(p.replied_on, today);

  elsif to_stage = 'meeting_booked' then
    if not private.sales_upcoming(target) then
      raise exception 'Book the call on the calendar. The lead moves here by itself.' using errcode = 'P0001';
    end if;

  elsif to_stage in ('meeting_done', 'proposal_sent', 'won') then
    if to_stage = 'proposal_sent' then
      p.proposal_url := coalesce(nullif(btrim(fields ->> 'proposalUrl'), ''), p.proposal_url);
      p.proposal_sent_on := coalesce(p.proposal_sent_on, today);
    elsif to_stage = 'won' then
      p.won_service := coalesce(nullif(btrim(fields ->> 'service'), ''), p.won_service);
      p.won_value := coalesce(nullif(fields ->> 'value', '')::numeric, p.won_value);
      p.won_currency := coalesce(nullif(fields ->> 'currency', ''), p.won_currency, 'USD');
      p.won_on := coalesce(given, p.won_on, today);
    end if;

  elsif to_stage = 'lost' then
    p.lost_reason := left(nullif(btrim(fields ->> 'reason'), ''), 1000);
    p.lost_on := today;

  elsif to_stage = 'nurture' then
    p.revisit_on := given;
    if given <= today then raise exception 'Pick a revisit date after today.' using errcode = 'P0001'; end if;
  end if;

  update public.app_sales_people x
  set stage = to_stage,
      furthest = case
        when private.sales_rank(to_stage) between 1 and private.sales_rank(p.stage) - 1 then private.sales_rank(to_stage)
        else x.furthest end,
      request_sent_on = p.request_sent_on, connected_on = p.connected_on,
      message_number = p.message_number, last_message_on = p.last_message_on,
      next_message_on = p.next_message_on, reply_summary = p.reply_summary,
      replied_on = p.replied_on, proposal_url = p.proposal_url, proposal_sent_on = p.proposal_sent_on,
      won_service = p.won_service, won_value = p.won_value, won_currency = p.won_currency, won_on = p.won_on,
      lost_reason = p.lost_reason, lost_on = p.lost_on, revisit_on = p.revisit_on
  where x.id = target;

  if p.stage <> to_stage then
    perform private.sales_log(target, 'stage',
      'Moved from ' || private.sales_stage_label(p.stage) || ' to ' || private.sales_stage_label(to_stage),
      case to_stage
        when 'lost' then p.lost_reason
        when 'nurture' then 'Revisit on ' || to_char(p.revisit_on, 'DD Mon YYYY')
        when 'proposal_sent' then p.proposal_url
        when 'won' then p.won_service || ', ' || p.won_currency || ' ' || to_char(p.won_value, 'FM999,999,999,990')
      end);
  end if;
end;
$$;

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
    'callPrep', p.call_prep, 'starred', p.starred_at is not null,
    'profileId', p.profile_id, 'campaignId', p.campaign_id, 'ownerId', p.owner_id,
    'lastMessageOn', p.last_message_on, 'proposalSentOn', p.proposal_sent_on,
    'wonOn', p.won_on, 'lostOn', p.lost_on, 'missing', private.sales_missing(p)
  );
$$;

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
          p.created_at desc, p.id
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

create or replace function public.app_sales_set_star(target uuid, starred boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_sales();
  update public.app_sales_people p
  set starred_at = case when starred then coalesce(p.starred_at, now()) end
  where p.id = target and p.archived_at is null;
  if not found then
    raise exception 'This person is no longer here.' using errcode = 'P0001';
  end if;
end;
$$;

revoke all on function public.app_sales_set_star(uuid, boolean) from public, anon, service_role;
grant execute on function public.app_sales_set_star(uuid, boolean) to authenticated;

create or replace function public.app_sales_bulk(targets uuid[], change jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  target uuid;
  changed integer := 0;
  failed integer := 0;
  problem text;
begin
  perform private.require_sales();
  if change ->> 'kind' = 'remove' then perform private.require_sales('setup'); end if;

  foreach target in array targets[1:1000] loop
    begin
      case change ->> 'kind'
        when 'stage' then
          perform private.sales_move(target, change ->> 'value', coalesce(change -> 'fields', '{}'::jsonb));
        when 'temperature' then perform public.app_sales_set_temperature(target, change ->> 'value');
        when 'owner' then perform public.app_sales_set_owner(target, (change ->> 'value')::uuid);
        when 'star' then perform public.app_sales_set_star(target, change ->> 'value' = 'on');
        when 'profile' then
          update public.app_sales_people set profile_id = nullif(change ->> 'value', '')::uuid where id = target;
        when 'campaign' then
          update public.app_sales_people set campaign_id = nullif(change ->> 'value', '')::uuid where id = target;
        when 'remove' then perform public.app_sales_remove_person(target);
      end case;
      changed := changed + 1;
    exception when raise_exception then
      failed := failed + 1;
      problem := coalesce(problem, sqlerrm);
    end;
  end loop;
  return jsonb_build_object('changed', changed, 'failed', failed, 'problem', problem);
end;
$$;

drop function if exists public.app_sales_import_matches(text[]);

create or replace function public.app_sales_import_matches(urls text[], ids text[])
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
      select distinct on (private.linkedin_key(u.url)) u.url, private.sales_linkedin_id(u.lid) as lid
      from unnest(urls, ids) as u(url, lid)
      where private.linkedin_key(u.url) is not null
    ) m
    cross join lateral (
      select x.* from public.app_sales_people x
      where x.archived_at is null
        and (x.linkedin_key = private.linkedin_key(m.url) or x.linkedin_id = m.lid)
      order by x.linkedin_key = private.linkedin_key(m.url) desc
      limit 1
    ) p
    left join public.app_sales_campaigns c on c.id = p.campaign_id
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.app_sales_import_matches(text[], text[]) from public, anon, service_role;
grant execute on function public.app_sales_import_matches(text[], text[]) to authenticated;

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
      and not exists (
        select 1 from public.app_sales_people q
        where q.archived_at is null and q.linkedin_id = private.sales_linkedin_id(r ->> 'linkedinId')
      )
  ), saved as (
    insert into public.app_sales_people as p (
      full_name, linkedin_url, company, role_kind, job_title, email, phone, location, background,
      company_linkedin_url, company_website, linkedin_id,
      profile_id, campaign_id, owner_id, import_id, created_by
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
      lead_owner, batch, me
    from rows
    on conflict (linkedin_key) do update
      set archived_at = null, stage = 'sourced', import_id = excluded.import_id,
        linkedin_id = coalesce(excluded.linkedin_id, p.linkedin_id)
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
      linkedin_id = coalesce(p.linkedin_id, private.sales_linkedin_id(r ->> 'linkedinId')),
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
