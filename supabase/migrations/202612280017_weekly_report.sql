-- The performance report goes week by week. Everyone can read their own, and it is sent by itself.

alter table public.app_people_settings
  -- 1 is Monday, 7 is Sunday.
  add column report_day integer not null default 6 check (report_day between 1 and 7),
  add column report_time time not null default '21:00';

-- Only the Super Admin changes these two, so the table itself does not let anyone.
create function public.app_report_time_save(new_day integer, new_time time)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (select private.is_super_admin()) then
    raise exception 'Only the Super Admin can change this.' using errcode = '42501';
  end if;
  update public.app_people_settings set report_day = new_day, report_time = new_time where id;
end;
$$;

-- When the newest report went out, and the Monday of its week.
-- From Friday on it is about that week, before Friday about the week before.
create function private.report_moment(at timestamptz)
returns table (goes_out timestamptz, week date)
language sql
stable
security definer
set search_path = ''
as $$
  select (d.day + s.report_time) at time zone 'Asia/Karachi',
    date_trunc('week', d.day)::date - case when s.report_day >= 5 then 0 else 7 end
  from public.app_people_settings s
  cross join lateral (select at at time zone 'Asia/Karachi' as here) t
  cross join lateral (select date_trunc('week', t.here)::date + s.report_day - 1 as day) w
  cross join lateral (
    select case when w.day + s.report_time <= t.here then w.day else w.day - 7 end as day
  ) d
  where s.id
$$;

-- Who got which report. The dashboard shows the newest one until it is opened.
create table public.app_weekly_reports (
  week date not null check (extract(isodow from week) = 1),
  profile_id uuid not null references public.app_profiles (id) on delete cascade,
  -- The report of the whole team, for the Super Admin and an Admin who has the tab.
  whole boolean not null default false,
  made_at timestamptz not null default now(),
  seen_at timestamptz,
  email_tries integer not null default 0,
  emailed_at timestamptz,
  primary key (week, profile_id)
);
create index app_weekly_reports_person_idx on public.app_weekly_reports (profile_id, week desc);

alter table public.app_weekly_reports enable row level security;
revoke all on public.app_weekly_reports from public, anon, authenticated;
grant select on public.app_weekly_reports to authenticated;
create policy "own weekly reports" on public.app_weekly_reports
  for select to authenticated
  using ((select private.has_active_account()) and profile_id = (select auth.uid()));

create function public.app_weekly_report_seen(target date)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.app_weekly_reports r set seen_at = now()
  where r.profile_id = (select auth.uid()) and r.week = target and r.seen_at is null;
  update public.app_notifications n set read_at = now()
  where n.profile_id = (select auth.uid()) and n.kind = 'performance' and n.read_at is null
    and n.href = '/performance?week=' || to_char(target, 'IYYY-"W"IW');
$$;

-- "21 to 27 Dec", "28 Dec to 3 Jan"
create function private.week_text(week date)
returns text
language sql
immutable
set search_path = ''
as $$
  select to_char(week, case when date_trunc('month', week) = date_trunc('month', week + 6)
      then 'FMDD' else 'FMDD Mon' end)
    || ' to ' || to_char(week + 6, 'FMDD Mon')
$$;

alter table public.app_notifications drop constraint app_notifications_kind_known;
alter table public.app_notifications
  add constraint app_notifications_kind_known check (
    kind in (
      'env_access',
      'project_member',
      'project_lead',
      'week_planned',
      'task_assigned',
      'session_revoked',
      'sales_meeting',
      'sales_meeting_soon',
      'sales_notes_due',
      'sales_step',
      'sales_follow_up',
      'task_chat',
      'task_people',
      'team_chat',
      'channel_chat',
      'channel_people',
      'announcement',
      'contract',
      'client_meeting',
      'client_file',
      'client_payment',
      'performance'
    )
  );

-- Called every few minutes. Makes the reports once their time has come, and gives back
-- who still has to get the email. A failed email is tried three times.
create function public.app_weekly_report_due(at timestamptz default now())
returns table (profile_id uuid, email text, name text, week date, whole boolean)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  goes_out timestamptz;
  this_week date;
  link text;
begin
  select m.goes_out, m.week into goes_out, this_week from private.report_moment(at) m;
  -- A day later is too late. This also keeps an old week quiet the first time this runs.
  if at >= goes_out + interval '1 day' then
    return;
  end if;
  perform pg_advisory_xact_lock(hashtext('app_weekly_reports'));

  if not exists (select 1 from public.app_weekly_reports r where r.week = this_week) then
    with busy as (
      select distinct p.profile_id
      from public.app_work_tasks t
      join public.app_work_people p on p.id = t.person_id
      where t.task_date between this_week and this_week + 6
    ), heads as (
      select a.id from public.app_profiles a
      where a.role = 'owner' and private.has_tab(a.id, 'performance')
        and exists (select 1 from busy)
    )
    insert into public.app_weekly_reports (week, profile_id, whole)
    select this_week, a.id, a.id in (select h.id from heads h)
    from public.app_profiles a
    where a.is_active and a.archived_at is null
      and (a.id in (select h.id from heads h) or a.id in (select b.profile_id from busy b));

    link := '/performance?week=' || to_char(this_week, 'IYYY-"W"IW');
    perform private.deliver_notification(
      array(select r.profile_id from public.app_weekly_reports r where r.week = this_week and not r.whole),
      'performance', 'Performance report',
      'Your performance report for ' || private.week_text(this_week) || ' is available.', link
    );
    perform private.deliver_notification(
      array(select r.profile_id from public.app_weekly_reports r where r.week = this_week and r.whole),
      'performance', 'Performance report',
      'The performance report of the team for ' || private.week_text(this_week) || ' is available.', link
    );
  end if;

  return query
    with sending as (
      update public.app_weekly_reports r set email_tries = r.email_tries + 1
      where r.week = this_week and r.emailed_at is null and r.email_tries < 3
      returning r.profile_id, r.week, r.whole
    )
    -- Not every profile has an email on it, the login always does.
    select s.profile_id, coalesce(p.email, u.email)::text,
      coalesce(p.first_name, p.full_name)::text, s.week, s.whole
    from sending s
    join public.app_profiles p on p.id = s.profile_id
    join auth.users u on u.id = p.id
    where p.is_active and p.archived_at is null and coalesce(p.email, u.email) is not null;
end;
$$;

create function public.app_weekly_report_emailed(target date, accounts uuid[])
returns void
language sql
security definer
set search_path = ''
as $$
  update public.app_weekly_reports r set emailed_at = now()
  where r.week = target and r.profile_id = any (accounts);
$$;

-- The tasks a report is worked out from: of everyone for who runs the tab, else only your own.
create function public.app_performance(from_day date, to_day date, target uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  everyone boolean := private.runs_tab('performance');
  me uuid := auth.uid();
begin
  if not coalesce(private.has_active_account(), false) then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  return (
    with people as (
      select p.id, p.name, p.profile_id, a.avatar_path, e.work_days
      from public.app_work_people p
      left join public.app_profiles a on a.id = p.profile_id
      left join public.app_employment_private e on e.profile_id = p.profile_id
      where (everyone or p.profile_id = me) and (target is null or p.id = target)
    ), tasks as (
      select t.id, t.number, t.project_number, t.title, t.status, t.task_date, t.expected_hours,
        t.person_id,
        case when j.id is not null then jsonb_build_object(
          'name', j.name, 'code', j.code, 'logo_path', j.logo_path, 'logo_dark_path', j.logo_dark_path
        ) end as project,
        (
          select coalesce(jsonb_agg(jsonb_build_object(
            'from_status', m.from_status, 'to_status', m.to_status, 'moved_at', m.moved_at
          ) order by m.moved_at, m.id), '[]')
          from public.app_work_task_moves m where m.task_id = t.id
        ) as moves
      from public.app_work_tasks t
      join people p on p.id = t.person_id
      left join public.app_work_projects j on j.id = t.project_id
      where t.task_date between from_day and to_day
    )
    select jsonb_build_object(
      'tasks', (
        select coalesce(jsonb_agg(to_jsonb(t) order by t.task_date desc, t.number desc), '[]') from tasks t
      ),
      'people', (
        select coalesce(jsonb_agg(to_jsonb(p) || jsonb_build_object('off', (
          select coalesce(jsonb_agg(a.day), '[]') from public.app_attendance a
          where a.profile_id = p.profile_id and a.status = 'off'
        ))), '[]')
        from people p
        where target is not null or not everyone or p.id in (select t.person_id from tasks t)
      )
    )
  );
end;
$$;

revoke all on function
  public.app_report_time_save(integer, time),
  private.report_moment(timestamptz),
  private.week_text(date),
  public.app_weekly_report_seen(date),
  public.app_weekly_report_due(timestamptz),
  public.app_weekly_report_emailed(date, uuid[]),
  public.app_performance(date, date, uuid)
from public, anon, authenticated;
grant execute on function
  public.app_report_time_save(integer, time),
  public.app_weekly_report_seen(date),
  public.app_performance(date, date, uuid)
to authenticated;
grant execute on function
  public.app_weekly_report_due(timestamptz),
  public.app_weekly_report_emailed(date, uuid[])
to service_role;
