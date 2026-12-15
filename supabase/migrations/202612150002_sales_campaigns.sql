-- Sales: campaigns. One campaign is one LinkedIn profile and one target,
-- like a tab in the salesperson's sheet. Leads are imported into a campaign.

-- The profile is typed, like "Ghulam". Nothing is required.
alter table public.app_sales_campaigns
  add column if not exists profile_name text not null default '';

do $$
declare
  c record;
begin
  for c in
    select distinct con.conname
    from pg_constraint con
    join pg_attribute a on a.attrelid = con.conrelid and a.attnum = any (con.conkey)
    where con.conrelid = 'public.app_sales_campaigns'::regclass
      and con.contype = 'c'
      and a.attname in ('name', 'profile_name')
  loop
    execute format('alter table public.app_sales_campaigns drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.app_sales_campaigns
  alter column name set default '',
  add constraint app_sales_campaigns_name_length check (char_length(name) <= 120),
  add constraint app_sales_campaigns_profile_name_length check (char_length(profile_name) <= 120);

-- Keep the profile of campaigns made before, as typed text.
update public.app_sales_campaigns c
set profile_name = left(p.name, 120)
from public.app_sales_profiles p
where c.profile_id = p.id and c.profile_name = '';

create or replace function public.app_sales_save_campaign(target uuid, payload jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_sales('setup');
  insert into public.app_sales_campaigns (id, name, profile_name)
  values (
    coalesce(target, gen_random_uuid()),
    left(coalesce(btrim(payload ->> 'name'), ''), 120),
    left(coalesce(btrim(payload ->> 'profileName'), ''), 120)
  )
  on conflict (id) do update set name = excluded.name, profile_name = excluded.profile_name;
end;
$$;

-- Newest first, archived last, with how many leads each one has.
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
      'leads', (
        select count(*) from public.app_sales_people p
        where p.campaign_id = c.id and p.archived_at is null
      ),
      'archived', c.archived_at is not null
    ) order by c.archived_at is not null, c.created_at desc)
    from public.app_sales_campaigns c
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.app_sales_campaign_list() from public, anon, service_role;
grant execute on function public.app_sales_campaign_list() to authenticated;
