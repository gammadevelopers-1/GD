-- Sales pages answer faster, with the same results as before.

-- These have no settings of their own, so the database can use its indexes.
create or replace function private.sales_rank(stage text)
returns integer
language sql
immutable
as $$
  select coalesce(array_position(array[
    'sourced', 'request_sent', 'connected', 'messaged', 'replied',
    'meeting_booked', 'meeting_done', 'proposal_sent', 'won'
  ], stage), 0);
$$;

create or replace function private.sales_shown(p public.app_sales_people, filters jsonb)
returns boolean
language sql
immutable
as $$
  select p.stage <> 'dormant' or filters ? 'stage' or filters ? 'search';
$$;

create or replace function private.sales_matches(p public.app_sales_people, f jsonb)
returns boolean
language sql
stable
as $$
  select p.archived_at is null
    and (f ->> 'warm' is null or p.warm_at is not null)
    and (f ->> 'profile' is null or p.profile_id = (f ->> 'profile')::uuid)
    and (f ->> 'campaign' is null or p.campaign_id = (f ->> 'campaign')::uuid)
    and (f ->> 'owner' is null or p.owner_id = (f ->> 'owner')::uuid)
    and coalesce(private.sales_in_scope(p, f), false)
    and (f ->> 'temperature' is null or p.temperature = f ->> 'temperature')
    and (f ->> 'stage' is null or p.stage = f ->> 'stage')
    and (f ->> 'missed' is null or (p.stage = 'meeting_booked' and coalesce(private.sales_flag(p) = 'no_show', false)))
    and (f ->> 'campaign' is not null or f ->> 'search' is not null or f ->> 'warm' is not null
      or case when f ? 'closed' then p.campaign_id is null or not (f -> 'closed' ? p.campaign_id::text)
        else private.sales_open_campaign(p) end)
    and (f ->> 'overdue' is null or coalesce(private.sales_overdue(p), false))
    and case when f ->> 'follow' is null then true
      else coalesce(private.sales_due_in(private.sales_next_due(p.id), f ->> 'follow'), false) end
    and (f ->> 'search' is null or
      (p.full_name || ' ' || p.company || ' ' || coalesce(p.linkedin_key, '') || ' ' || p.job_title)
        ilike '%' || replace(replace(replace(f ->> 'search', '\', '\\'), '%', '\%'), '_', '\_') || '%');
$$;

create or replace function private.sales_due_in(due date, part text)
returns boolean
language sql
stable
as $$
  select case part
    when 'none' then due is null
    when 'overdue' then due < private.sales_today()
    when 'today' then due = private.sales_today()
    when 'week' then due between private.sales_today() and private.sales_today() + 7
    else true
  end;
$$;

-- closed: campaigns in the archive, looked up once and not for every lead.
create or replace function private.sales_scope(f jsonb)
returns jsonb
language sql
stable security definer
set search_path = ''
as $$
  select (coalesce(f, '{}'::jsonb) - 'me' - 'shared')
    || jsonb_build_object('closed', to_jsonb(array(
      select c.id::text from public.app_sales_campaigns c where c.archived_at is not null
    ))) || case when private.is_owner() then '{}'::jsonb
    else jsonb_build_object('me', (select auth.uid()), 'shared', to_jsonb(array(
      select distinct m.person_id::text from public.app_sales_meetings m
      where (select auth.uid()) in (m.host_id, m.booked_by)
    ))) end;
$$;

-- These keep their plan between leads.
create or replace function private.sales_today()
returns date
language plpgsql
stable
set search_path = ''
as $$
begin
  return (
    select (now() at time zone s.timezone)::date from public.app_sales_settings s where s.id
  );
end;
$$;

create or replace function private.sales_next_due(target uuid)
returns date
language plpgsql
stable
set search_path = ''
as $$
begin
  return (
    select min(s.due_on) from public.app_sales_steps s
      where s.person_id = target and s.done_at is null and s.archived_at is null
  );
end;
$$;

create or replace function private.sales_overdue(p public.app_sales_people)
returns boolean
language plpgsql
stable
set search_path = ''
as $$
begin
  return (
    select p.next_message_on < private.sales_today()
        or exists (
          select 1 from public.app_sales_steps s
          where s.person_id = p.id and s.done_at is null and s.archived_at is null
            and s.due_on < private.sales_today()
        )
        or exists (
          select 1 from public.app_sales_meetings m
          where m.person_id = p.id and m.status = 'booked' and m.ends_at <= now()
        )
  );
end;
$$;

create or replace function private.sales_name(target uuid)
returns text
language plpgsql
stable
set search_path = ''
as $$
begin
  return (
    select coalesce(p.display_name, p.full_name) from public.app_profiles p where p.id = target
  );
end;
$$;

create or replace function private.sales_flag(p public.app_sales_people)
returns text
language plpgsql
stable
set search_path = ''
as $$
begin
  return (
    select case when p.stage <> 'meeting_booked' then null
        when exists (select 1 from public.app_sales_meetings m where m.person_id = p.id and m.status = 'booked') then
          case when exists (
            select 1 from public.app_sales_meetings m
            where m.person_id = p.id and (m.status = 'no_show' or (m.status = 'booked' and m.moved_from is not null))
          ) then 'rescheduled' end
        when (
          select m.status from public.app_sales_meetings m
          where m.person_id = p.id and m.status <> 'cancelled' order by m.starts_at desc limit 1
        ) = 'no_show' then 'no_show' end
  );
end;
$$;

create or replace function private.sales_misses(target uuid)
returns integer
language plpgsql
stable
set search_path = ''
as $$
begin
  return (
    select count(*)::integer from public.app_sales_meetings m where m.person_id = target and m.status = 'no_show'
  );
end;
$$;

create or replace function private.sales_card(p public.app_sales_people)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
begin
  return (
    select jsonb_build_object(
        'id', p.id, 'fullName', p.full_name, 'company', p.company,
        'jobTitle', p.job_title, 'roleKind', p.role_kind, 'linkedinUrl', p.linkedin_url,
        'stage', p.stage, 'stageAt', p.stage_at, 'temperature', p.temperature,
        'profile', (select x.name from public.app_sales_profiles x where x.id = p.profile_id),
        'campaign', (select x.name from public.app_sales_campaigns x where x.id = p.campaign_id),
        'owner', private.sales_name(p.owner_id),
        'requestSentOn', p.request_sent_on, 'connectedOn', p.connected_on,
        'messageNumber', p.message_number, 'nextMessageOn', p.next_message_on,
        'replySummary', left(p.reply_summary, 300), 'proposalUrl', p.proposal_url,
        'wonService', p.won_service, 'wonValue', p.won_value, 'wonCurrency', p.won_currency,
        'lostReason', p.lost_reason, 'revisitOn', p.revisit_on, 'createdAt', p.created_at,
        'flag', private.sales_flag(p),
        'misses', case when p.stage = 'meeting_booked' then private.sales_misses(p.id) else 0 end,
        'nextStepOn', s.due_on, 'nextStepKind', case when s.due_on is not null then s.kind end,
        'nextStep', case when s.id is not null then jsonb_build_object(
          'id', s.id, 'title', s.title, 'owner', private.sales_name(s.owner_id), 'dueOn', s.due_on, 'kind', s.kind
        ) end,
        'meeting', (
          select jsonb_build_object('id', m.id, 'startsAt', m.starts_at, 'endsAt', m.ends_at)
          from public.app_sales_meetings m
          where m.person_id = p.id and m.status = 'booked'
          order by m.starts_at limit 1
        )
      )
      from (select 1) one
      left join lateral (
        select x.id, x.title, x.owner_id, x.due_on, x.kind from public.app_sales_steps x
        where x.person_id = p.id and x.done_at is null and x.archived_at is null
        order by x.due_on nulls last, x.created_at limit 1
      ) s on true
  );
end;
$$;

create or replace function private.sales_person_json(p public.app_sales_people)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
begin
  return (
    select private.sales_card(p) || jsonb_build_object(
        'chatUrl', p.chat_url, 'email', p.email, 'phone', p.phone, 'location', p.location,
        'timezone', p.timezone, 'background', p.background, 'reason', p.reason,
        'replySummary', p.reply_summary, 'offered', p.offered,
        'companyLinkedinUrl', p.company_linkedin_url, 'companyWebsite', p.company_website,
        'callPrep', p.call_prep, 'starred', p.starred_at is not null,
        'starBy', case when p.star_by is not null then private.sales_name(p.star_by) end, 'starChangedAt', p.star_changed_at,
        'profileId', p.profile_id, 'campaignId', p.campaign_id, 'ownerId', p.owner_id,
        'lastMessageOn', p.last_message_on, 'proposalSentOn', p.proposal_sent_on,
        'wonOn', p.won_on, 'lostOn', p.lost_on, 'missing', private.sales_missing(p),
        'shareToken', p.share_token, 'warm', p.warm_at is not null
      )
  );
end;
$$;

create or replace function public.app_sales_board(filters jsonb default '{}'::jsonb, per_stage integer default 50)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  today date := private.sales_today();
begin
  perform private.require_sales('sales_pipeline');
  perform private.sales_wake();
  filters := private.sales_scope(filters);
  return (
    with hits as (
      select p.id, p.stage,
        row_number() over (
          partition by p.stage
          order by (
            coalesce(p.next_message_on < today, false)
            or exists (
              select 1 from public.app_sales_steps s
              where s.person_id = p.id and s.done_at is null and s.archived_at is null and s.due_on < today
            )
            or exists (
              select 1 from public.app_sales_meetings m
              where m.person_id = p.id and m.status = 'booked' and m.ends_at <= now()
            )
          ) desc, p.stage_at desc, p.id
        ) as place,
        count(*) over (partition by p.stage) as total
      from public.app_sales_people p
      where private.sales_matches(p, filters)
    )
    select coalesce(jsonb_object_agg(g.stage, jsonb_build_object('total', g.total, 'cards', g.cards)), '{}'::jsonb)
    from (
      select h.stage, max(h.total) as total,
        jsonb_agg(private.sales_card(p) order by h.place) as cards
      from hits h join public.app_sales_people p on p.id = h.id
      where h.place <= least(per_stage, 200)
      group by h.stage
    ) g
  );
end;
$$;

create or replace function public.app_sales_campaign_list(who uuid default null::uuid)
returns jsonb
language plpgsql
stable security definer
set search_path = ''
as $$
declare
  every boolean := private.is_owner();
  f jsonb;
begin
  perform private.require_sales('sales_campaigns');
  if not every then who := null; end if;
  f := private.sales_scope('{}');
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', c.id, 'name', c.name, 'profileName', c.profile_name,
      'leads', coalesce(n.leads, 0),
      'contacted', coalesce(n.contacted, 0),
      'replied', coalesce(n.replied, 0),
      'missed', coalesce(n.missed, 0),
      'profiles', coalesce(g.profiles, '[]'::jsonb),
      'members', case when every then to_jsonb(c.member_ids) else '[]'::jsonb end,
      'archived', c.archived_at is not null
    ) order by c.archived_at is not null, c.created_at desc)
    from public.app_sales_campaigns c
    left join lateral (
      select
        count(*) as leads,
        count(*) filter (where p.stage <> 'sourced') as contacted,
        count(*) filter (where case when p.stage = 'meeting_booked' then private.sales_flag(p) = 'no_show' end) as missed,
        count(*) filter (where p.stage in ('replied', 'meeting_booked', 'meeting_done', 'proposal_sent', 'won')) as replied
      from public.app_sales_people p
      where p.campaign_id = c.id and p.archived_at is null
        and (who is null or p.owner_id = who) and private.sales_in_scope(p, f)
    ) n on true
    left join lateral (
      select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'color', x.color, 'leads', x.leads)
        order by x.leads desc, x.name) as profiles
      from (
        select x.id, x.name, x.color, count(*) as leads
        from public.app_sales_people p
        join public.app_sales_profiles x on x.id = p.profile_id
        where p.campaign_id = c.id and p.archived_at is null
          and (who is null or p.owner_id = who) and private.sales_in_scope(p, f)
        group by x.id, x.name, x.color
      ) x
    ) g on true
    where (every and who is null) or n.leads > 0 or coalesce(who, (select auth.uid())) = any(c.member_ids)
  ), '[]'::jsonb);
end;
$$;

create or replace function public.app_sales_dashboard(since date default null::date)
returns jsonb
language plpgsql
stable security definer
set search_path = ''
as $$
declare
  zone text;
  today date := private.sales_today();
begin
  perform private.require_sales('review');
  select s.timezone into zone from public.app_sales_settings s where s.id;

  return jsonb_build_object(
    'funnel', coalesce((
      select jsonb_agg(row_to_json(f)::jsonb order by f.name nulls last)
      from (
        select p.profile_id as id, x.name,
          array[count(*) filter (where p.furthest >= 1),
            count(*) filter (where p.furthest >= 2),
            count(*) filter (where p.furthest >= 3),
            count(*) filter (where p.furthest >= 4),
            count(*) filter (where p.furthest >= 5),
            count(*) filter (where p.furthest >= 6),
            count(*) filter (where p.furthest >= 7),
            count(*) filter (where p.furthest >= 8),
            count(*) filter (where p.furthest >= 9)
          ] as reached
        from public.app_sales_people p
        left join public.app_sales_profiles x on x.id = p.profile_id
        where p.archived_at is null
          and (since is null or (p.created_at at time zone zone)::date >= since)
        group by p.profile_id, x.name
      ) f
    ), '[]'::jsonb),
    'meetings', (
      select jsonb_build_object(
        'booked', count(*) filter (where since is null or (m.created_at at time zone zone)::date >= since),
        'held', count(*) filter (where m.status = 'done' and (since is null or (m.starts_at at time zone zone)::date >= since)),
        'noShow', count(*) filter (where m.status = 'no_show' and (since is null or (m.starts_at at time zone zone)::date >= since)),
        'upcoming', count(*) filter (where m.status = 'booked' and m.ends_at > now()),
        'notesDue', count(*) filter (where m.status = 'booked' and m.ends_at <= now())
      )
      from public.app_sales_meetings m
      join public.app_sales_people p on p.id = m.person_id and p.archived_at is null
    ),
    'weeks', (
      select jsonb_agg(jsonb_build_object(
        'startsOn', w.monday,
        'held', (
          select count(*) from public.app_sales_meetings m
          join public.app_sales_people p on p.id = m.person_id and p.archived_at is null
          where m.status = 'done' and (m.starts_at at time zone zone)::date between w.monday and w.monday + 6
        ),
        'noShow', (
          select count(*) from public.app_sales_meetings m
          join public.app_sales_people p on p.id = m.person_id and p.archived_at is null
          where m.status = 'no_show' and (m.starts_at at time zone zone)::date between w.monday and w.monday + 6
        )
      ) order by w.monday)
      from (
        select (date_trunc('week', today::timestamp)::date - 7 * back) as monday from generate_series(0, 7) back
      ) w
    ),
    'proposals', (
      select count(*) from public.app_sales_people p
      where p.archived_at is null and p.proposal_sent_on is not null and (since is null or p.proposal_sent_on >= since)
    ),
    'wins', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'fullName', p.full_name, 'company', p.company, 'service', p.won_service,
        'value', p.won_value, 'currency', p.won_currency, 'wonOn', p.won_on,
        'profile', (select x.name from public.app_sales_profiles x where x.id = p.profile_id)
      ) order by p.won_on desc)
      from public.app_sales_people p
      where p.archived_at is null and p.stage = 'won' and (since is null or p.won_on >= since)
    ), '[]'::jsonb),
    'overdueSteps', (
      select count(*) from public.app_sales_steps s
      join public.app_sales_people p on p.id = s.person_id and p.archived_at is null
      where s.done_at is null and s.archived_at is null and s.due_on < today
    )
  );
end;
$$;
