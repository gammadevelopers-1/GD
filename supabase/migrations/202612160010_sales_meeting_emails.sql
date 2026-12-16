-- Sales: meeting emails go to a short list of people, and only after Google
-- Calendar has the meeting. Each email is sent once per booking or new time.

alter table public.app_sales_settings
  add column if not exists notify_emails text[] not null default '{}';

alter table public.app_sales_settings
  drop constraint if exists app_sales_settings_notify_emails_check,
  add constraint app_sales_settings_notify_emails_check check (cardinality(notify_emails) <= 10);

alter table public.app_sales_meetings
  add column if not exists confirmed_start timestamptz,
  add column if not exists warned_start timestamptz;

update public.app_sales_meetings
set confirmed_start = starts_at
where confirmed_start is null and sync_state = 'synced';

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
        'jobsRanAt', s.jobs_ran_at, 'notifyEmails', to_jsonb(s.notify_emails)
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

create or replace function public.app_sales_save_notify(emails text[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  clean text[] := array(
    select t.e from (
      select lower(btrim(x)) as e, min(n) as n
      from unnest(coalesce(emails, '{}')) with ordinality as u(x, n)
      where btrim(x) <> ''
      group by 1
    ) t
    order by t.n
  );
begin
  perform private.require_sales('setup');
  if cardinality(clean) > 10 then
    raise exception 'Up to 10 emails.' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from unnest(clean) e
    where length(e) > 254 or e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'
  ) then
    raise exception 'One of the emails is not right.' using errcode = 'P0001';
  end if;
  update public.app_sales_settings set notify_emails = clean, updated_at = now() where id;
end;
$$;

create or replace function public.app_sales_meeting_inboxes()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select to_jsonb(coalesce(
    nullif(s.notify_emails, '{}'),
    (select array[g.account_email] from public.app_sales_google g where g.id),
    (select array[coalesce(p.email, u.email)::text]
     from public.app_profiles p join auth.users u on u.id = p.id
     where p.id = s.host_id and p.is_active and p.archived_at is null),
    '{}'::text[]
  ))
  from public.app_sales_settings s
  where s.id;
$$;

create or replace function public.app_sales_claim_email(target uuid, kind text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.app_sales_meetings;
begin
  select * into m from public.app_sales_meetings x
  where x.id = target and x.status = 'booked'
  for update;
  if not found then
    return null;
  end if;
  if kind = 'confirmed' then
    if m.confirmed_start is not distinct from m.starts_at then
      return null;
    end if;
    update public.app_sales_meetings set confirmed_start = m.starts_at where id = target;
    return jsonb_build_object(
      'kind', case when m.confirmed_start is null then 'booked' else 'moved' end,
      'before', m.confirmed_start
    );
  elsif kind = 'failed' then
    if m.warned_start is not distinct from m.starts_at then
      return null;
    end if;
    update public.app_sales_meetings set warned_start = m.starts_at where id = target;
    return jsonb_build_object('kind', 'failed', 'before', m.warned_start);
  end if;
  return null;
end;
$$;

create or replace function public.app_sales_unclaim_email(target uuid, kind text, before timestamptz)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.app_sales_meetings x
  set confirmed_start = case when kind = 'confirmed' then before else x.confirmed_start end,
      warned_start = case when kind = 'failed' then before else x.warned_start end
  where x.id = target;
$$;

revoke all on function public.app_sales_save_notify(text[]) from public, anon, service_role;
grant execute on function public.app_sales_save_notify(text[]) to authenticated;

revoke all on function public.app_sales_meeting_inboxes() from public, anon, authenticated;
grant execute on function public.app_sales_meeting_inboxes() to service_role;

revoke all on function public.app_sales_claim_email(uuid, text) from public, anon, authenticated;
grant execute on function public.app_sales_claim_email(uuid, text) to service_role;

revoke all on function public.app_sales_unclaim_email(uuid, text, timestamptz) from public, anon, authenticated;
grant execute on function public.app_sales_unclaim_email(uuid, text, timestamptz) to service_role;
