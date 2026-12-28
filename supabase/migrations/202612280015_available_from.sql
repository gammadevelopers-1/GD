-- The time each person is available from, and how late they marked (28 Dec 2026).

alter table public.app_employment_private add column available_from time;

-- Their time on that day, so a new time later does not change old days.
alter table public.app_attendance add column expected_at time;

create or replace function private.minutes_late(came_at timestamptz, expected_at time)
returns integer
language sql
immutable
set search_path = ''
as $$
  select greatest(0, floor(extract(epoch from
    (came_at at time zone 'Asia/Karachi')::time - expected_at) / 60))::integer
$$;

create or replace function public.app_mark_attendance(new_status text, why text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  today date := private.pakistan_today();
begin
  if me is null or not private.has_active_account() then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  if not private.keeps_attendance(me) then
    raise exception 'Your attendance is not kept.' using errcode = 'P0001';
  end if;
  if new_status is null or new_status not in ('present', 'off') then
    raise exception 'Choose present or off.' using errcode = 'P0001';
  end if;
  if new_status = 'off' and not exists (
    select 1 from public.app_people_settings s
    left join public.app_employment_private e on e.profile_id = me
    where extract(isodow from today)::integer = any (coalesce(e.work_days, s.work_days))
  ) then
    raise exception 'Today is not a working day.' using errcode = 'P0001';
  end if;

  insert into public.app_attendance as a (profile_id, day, status, came_at, note, expected_at)
  values (
    me, today, new_status,
    case when new_status = 'present' then now() end,
    case when new_status = 'off' then nullif(left(btrim(why), 200), '') end,
    (select e.available_from from public.app_employment_private e where e.profile_id = me)
  )
  on conflict (profile_id, day) do update
  set status = excluded.status,
      note = excluded.note,
      came_at = coalesce(a.came_at, excluded.came_at),
      updated_at = now();

  update public.app_people_settings s set starts_on = today
  where s.id and s.starts_on is null;
end;
$$;

-- A new time counts from today on.
create or replace function private.available_from_today()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.app_attendance a
  set expected_at = new.available_from
  where a.profile_id = new.profile_id and a.day = private.pakistan_today();
  return null;
end;
$$;

create trigger available_from_today
  after insert or update of available_from on public.app_employment_private
  for each row execute function private.available_from_today();

drop function public.app_attendance_totals(date, date, uuid);
create function public.app_attendance_totals(
  from_day date,
  to_day date,
  target uuid default null
)
returns table (
  profile_id uuid,
  since date,
  leaves integer,
  present integer,
  off integer,
  absent integer,
  work_days integer[],
  late integer,
  available_from time
)
language sql
stable
security definer
set search_path = ''
as $$
  with people as (
    select p.id,
      greatest(
        s.starts_on,
        e.start_date,
        (p.created_at at time zone 'Asia/Karachi')::date
      ) as since,
      least(
        to_day,
        private.pakistan_today() - 1,
        (p.archived_at at time zone 'Asia/Karachi')::date
      ) as until,
      s.starts_on,
      coalesce(e.work_days, s.work_days) as work_days,
      coalesce(e.leaves_per_year, s.leaves_per_year) as leaves,
      e.available_from
    from public.app_profiles p
    cross join public.app_people_settings s
    left join public.app_employment_private e on e.profile_id = p.id
    where private.has_active_account()
      and (p.id = auth.uid() or private.is_owner())
      and (target is null or p.id = target)
      and private.keeps_attendance(p.id)
  )
  select
    p.id,
    case when p.starts_on is not null then p.since end,
    p.leaves,
    m.present, m.off,
    case when p.starts_on is null then 0 else (
      select count(*)::integer
      from generate_series(greatest(from_day, p.since)::timestamp, p.until::timestamp, interval '1 day') d
      where extract(isodow from d)::integer = any (p.work_days)
        and not exists (
          select 1 from public.app_attendance a where a.profile_id = p.id and a.day = d::date
        )
    ) end,
    p.work_days, m.late, p.available_from
  from people p
  cross join lateral (
    select
      count(*) filter (where a.status = 'present')::integer as present,
      count(*) filter (where a.status = 'off')::integer as off,
      count(*) filter (where a.status = 'present'
        and private.minutes_late(a.came_at, a.expected_at) > 0)::integer as late
    from public.app_attendance a
    where a.profile_id = p.id and a.day between from_day and to_day
  ) m;
$$;

revoke all on function
  private.minutes_late(timestamptz, time),
  private.available_from_today(),
  public.app_attendance_totals(date, date, uuid)
from public, anon, authenticated;
grant execute on function public.app_attendance_totals(date, date, uuid) to authenticated;
