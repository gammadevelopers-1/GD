-- Working days for one person (24 Dec 2026). Empty means the same days as the team.

alter table public.app_employment_private
  add column work_days integer[]
    check (cardinality(work_days) > 0 and work_days <@ '{1,2,3,4,5,6,7}'::integer[]);

-- Only today can be marked, and the time is the server's own.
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

  insert into public.app_attendance as a (profile_id, day, status, came_at, note)
  values (
    me, today, new_status,
    case when new_status = 'present' then now() end,
    case when new_status = 'off' then nullif(left(btrim(why), 200), '') end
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

-- It returns one more column now, so it has to be made again.
drop function public.app_attendance_totals(date, date, uuid);

-- One row for each person whose attendance is kept. A Super Admin gets everyone,
-- others only get themselves. Today is never absent, because the day is not over.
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
  work_days integer[]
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
      coalesce(e.leaves_per_year, s.leaves_per_year) as leaves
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
    (select count(*)::integer from public.app_attendance a
     where a.profile_id = p.id and a.status = 'present' and a.day between from_day and to_day),
    (select count(*)::integer from public.app_attendance a
     where a.profile_id = p.id and a.status = 'off' and a.day between from_day and to_day),
    case when p.starts_on is null then 0 else (
      select count(*)::integer
      from generate_series(greatest(from_day, p.since)::timestamp, p.until::timestamp, interval '1 day') d
      where extract(isodow from d)::integer = any (p.work_days)
        and not exists (
          select 1 from public.app_attendance a where a.profile_id = p.id and a.day = d::date
        )
    ) end,
    p.work_days
  from people p;
$$;

revoke all on function public.app_attendance_totals(date, date, uuid) from public, anon;
grant execute on function public.app_attendance_totals(date, date, uuid) to authenticated;
