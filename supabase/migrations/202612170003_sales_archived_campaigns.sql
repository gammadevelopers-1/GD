-- Leads of an archived campaign stay out of Pipeline and Today. Their campaign
-- page and search still find them.

create or replace function private.sales_open_campaign(p public.app_sales_people)
returns boolean
language sql
stable
set search_path = ''
as $$
  select p.campaign_id is null or exists (
    select 1 from public.app_sales_campaigns c where c.id = p.campaign_id and c.archived_at is null
  );
$$;

create or replace function private.sales_matches(p public.app_sales_people, f jsonb)
returns boolean
language sql
stable
set search_path = ''
as $$
  select p.archived_at is null
    and (f ->> 'campaign' is not null or f ->> 'search' is not null or private.sales_open_campaign(p))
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

create or replace function public.app_sales_today(only_mine boolean default false)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  zone text;
  today date;
begin
  perform private.require_sales();
  perform private.sales_wake();
  select s.timezone into zone from public.app_sales_settings s where s.id;
  today := private.sales_today();

  return jsonb_build_object(
    'meetings', coalesce((
      select jsonb_agg(private.sales_meeting_json(m) order by m.starts_at)
      from public.app_sales_meetings m
      join public.app_sales_people p on p.id = m.person_id and p.archived_at is null
      where m.status in ('booked', 'done')
        and (m.starts_at at time zone zone)::date between today and today + 7
        and (not only_mine or me in (m.host_id, m.booked_by, p.owner_id))
    ), '[]'::jsonb),
    'notesDue', coalesce((
      select jsonb_agg(private.sales_meeting_json(m) order by m.starts_at)
      from public.app_sales_meetings m
      join public.app_sales_people p on p.id = m.person_id and p.archived_at is null
      where m.status = 'booked' and m.ends_at <= now()
        and (not only_mine or me in (m.host_id, p.owner_id))
    ), '[]'::jsonb),
    'steps', coalesce((
      select jsonb_agg(private.sales_step_json(s) order by s.due_on nulls last, s.created_at)
      from public.app_sales_steps s
      join public.app_sales_people p on p.id = s.person_id and p.archived_at is null
      where s.done_at is null and s.archived_at is null and (s.due_on is null or s.due_on <= today + 7)
        and (not only_mine or s.owner_id = me or (s.side = 'theirs' and p.owner_id = me))
    ), '[]'::jsonb),
    'messages', coalesce((
      select jsonb_agg(private.sales_card(p) order by p.next_message_on, p.full_name)
      from (
        select * from public.app_sales_people p
        where p.archived_at is null and p.next_message_on <= today
          and (not only_mine or p.owner_id = me) and private.sales_open_campaign(p)
        order by p.next_message_on, p.full_name limit 100
      ) p
    ), '[]'::jsonb),
    'messagesTotal', (
      select count(*) from public.app_sales_people p
      where p.archived_at is null and p.next_message_on <= today
        and (not only_mine or p.owner_id = me) and private.sales_open_campaign(p)
    )
  );
end;
$$;
