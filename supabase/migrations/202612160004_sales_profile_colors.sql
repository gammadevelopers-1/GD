-- Sales: every LinkedIn profile keeps one colour, so its leads stand out.
-- A CSV file is linked to a profile when it is imported, not the campaign.

alter table public.app_sales_profiles
  add column if not exists color smallint not null default 0 check (color between 0 and 9);

update public.app_sales_profiles x
set color = (n.place - 1) % 10
from (
  select id, row_number() over (order by created_at, id) as place
  from public.app_sales_profiles
) n
where n.id = x.id;

create or replace function private.sales_profile_color()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.color := (select count(*) from public.app_sales_profiles) % 10;
  return new;
end;
$$;

drop trigger if exists app_sales_profiles_color on public.app_sales_profiles;
create trigger app_sales_profiles_color
  before insert on public.app_sales_profiles
  for each row execute function private.sales_profile_color();

create or replace function public.app_sales_options()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_sales();
  return (
    select jsonb_build_object(
      'today', private.sales_today(),
      'settings', jsonb_build_object(
        'hostId', s.host_id, 'host', coalesce(private.sales_name(s.host_id), 'Host'),
        'timezone', s.timezone, 'dayFrom', s.day_from, 'dayTo', s.day_to,
        'workDays', to_jsonb(s.work_days), 'callMinutes', s.call_minutes,
        'remindMinutes', s.remind_minutes, 'digestTime', s.digest_time,
        'messageGapDays', s.message_gap_days, 'maxMessages', s.max_messages,
        'jobsRanAt', s.jobs_ran_at
      ),
      'google', (
        select jsonb_build_object(
          'email', g.account_email, 'connectedAt', g.connected_at,
          'lastOkAt', g.last_ok_at, 'lastError', g.last_error
        ) from public.app_sales_google g where g.id
      ),
      'profiles', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', x.id, 'name', x.name, 'linkedinUrl', x.linkedin_url, 'region', x.region,
          'industry', x.industry, 'offer', x.offer, 'color', x.color, 'archived', x.archived_at is not null
        ) order by x.archived_at is not null, x.created_at)
        from public.app_sales_profiles x
      ), '[]'::jsonb),
      'campaigns', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', x.id, 'name', x.name, 'profileId', x.profile_id, 'archived', x.archived_at is not null
        ) order by x.archived_at is not null, x.created_at)
        from public.app_sales_campaigns x
      ), '[]'::jsonb),
      'team', coalesce((
        select jsonb_agg(jsonb_build_object('id', p.id, 'name', coalesce(p.display_name, p.full_name)) order by p.full_name)
        from public.app_profiles p
        where p.is_active and p.archived_at is null and (p.role = 'owner' or p.sales_access)
      ), '[]'::jsonb)
    )
    from public.app_sales_settings s where s.id
  );
end;
$$;

create or replace function public.app_sales_add_profile(profile_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  clean text := left(btrim(coalesce(profile_name, '')), 80);
  found uuid;
begin
  perform private.require_sales('setup');
  if clean = '' then
    raise exception 'Type the profile name.' using errcode = 'P0001';
  end if;
  select x.id into found from public.app_sales_profiles x
  where lower(x.name) = lower(clean)
  order by x.archived_at is not null, x.created_at
  limit 1;
  if found is not null then
    update public.app_sales_profiles set archived_at = null where id = found;
    return found;
  end if;
  insert into public.app_sales_profiles (name) values (clean) returning id into found;
  return found;
end;
$$;

revoke all on function public.app_sales_add_profile(text) from public, anon, service_role;
grant execute on function public.app_sales_add_profile(text) to authenticated;

create or replace function public.app_sales_campaign_list()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_sales();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', c.id, 'name', c.name, 'profileName', c.profile_name,
      'leads', coalesce(n.leads, 0),
      'contacted', coalesce(n.contacted, 0),
      'replied', coalesce(n.replied, 0),
      'profiles', coalesce(f.profiles, '[]'::jsonb),
      'archived', c.archived_at is not null
    ) order by c.archived_at is not null, c.created_at desc)
    from public.app_sales_campaigns c
    left join lateral (
      select
        count(*) as leads,
        count(*) filter (where p.stage <> 'sourced') as contacted,
        count(*) filter (where p.stage in (
          'replied', 'meeting_booked', 'meeting_done', 'proposal_sent', 'won'
        )) as replied
      from public.app_sales_people p
      where p.campaign_id = c.id and p.archived_at is null
    ) n on true
    left join lateral (
      select jsonb_agg(jsonb_build_object(
        'id', g.id, 'name', g.name, 'color', g.color, 'leads', g.leads
      ) order by g.leads desc, g.name) as profiles
      from (
        select x.id, x.name, x.color, count(*) as leads
        from public.app_sales_people p
        join public.app_sales_profiles x on x.id = p.profile_id
        where p.campaign_id = c.id and p.archived_at is null
        group by x.id, x.name, x.color
      ) g
    ) f on true
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.app_sales_campaign_list() from public, anon, service_role;
grant execute on function public.app_sales_campaign_list() to authenticated;
