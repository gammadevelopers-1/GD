-- Employee records and attendance (23 Dec 2026).

-- Employee records ------------------------------------------------------------------

-- Empty leaves_per_year means the number everyone gets. Empty keeps_attendance means
-- yes for the team and no for a Super Admin.
alter table public.app_employment_private
  add column leaves_per_year integer check (leaves_per_year between 0 and 365),
  add column keeps_attendance boolean;

-- A bank screenshot is a document with the month it paid for.
alter table public.app_documents
  add column salary_month date check (extract(day from salary_month) = 1),
  add column salary_paid numeric(14, 2) check (salary_paid >= 0);

create unique index app_documents_salary_month_idx
  on public.app_documents (profile_id, salary_month)
  where archived_at is null and salary_month is not null;

create table public.app_people_settings (
  id boolean primary key default true check (id),
  leaves_per_year integer not null default 14 check (leaves_per_year between 0 and 365),
  salary_day integer check (salary_day between 1 and 31),
  work_days integer[] not null default '{1,2,3,4,5}'
    check (cardinality(work_days) > 0 and work_days <@ '{1,2,3,4,5,6,7}'::integer[]),
  -- Set by the first person who marks a day. Nobody is absent before it.
  starts_on date
);
insert into public.app_people_settings default values;

alter table public.app_people_settings enable row level security;
create policy "team reads people settings" on public.app_people_settings
  for select to authenticated using ((select private.has_active_account()));
create policy "owner edits people settings" on public.app_people_settings
  for update to authenticated
  using ((select private.is_owner())) with check ((select private.is_owner()));
revoke all on public.app_people_settings from anon, authenticated;
grant select on public.app_people_settings to authenticated;
grant update (leaves_per_year, salary_day, work_days) on public.app_people_settings to authenticated;

-- Attendance ------------------------------------------------------------------------

create table public.app_attendance (
  profile_id uuid not null references public.app_profiles (id) on delete cascade,
  day date not null,
  status text not null check (status in ('present', 'off')),
  came_at timestamptz,
  note text check (char_length(note) <= 200),
  updated_at timestamptz not null default now(),
  primary key (profile_id, day),
  check (status = 'off' or came_at is not null)
);
create index app_attendance_day_idx on public.app_attendance (day);

-- Read only for everyone. Marking goes through app_mark_attendance.
alter table public.app_attendance enable row level security;
create policy "own attendance or owner" on public.app_attendance
  for select to authenticated
  using (
    (select private.has_active_account())
    and (profile_id = (select auth.uid()) or (select private.is_owner()))
  );
revoke all on public.app_attendance from anon, authenticated;
grant select on public.app_attendance to authenticated;

create or replace function private.pakistan_today()
returns date
language sql
stable
set search_path = ''
as $$ select (now() at time zone 'Asia/Karachi')::date $$;

create or replace function private.keeps_attendance(target uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select coalesce(e.keeps_attendance, p.role <> 'owner')
     from public.app_profiles p
     left join public.app_employment_private e on e.profile_id = p.id
     where p.id = target),
    false
  );
$$;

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
    where extract(isodow from today)::integer = any (s.work_days)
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

-- One row for each person whose attendance is kept. A Super Admin gets everyone,
-- others only get themselves. Today is never absent, because the day is not over.
create or replace function public.app_attendance_totals(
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
  absent integer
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
      s.work_days,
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
    ) end
  from people p;
$$;

revoke all on function private.pakistan_today() from public, anon;
revoke all on function private.keeps_attendance(uuid) from public, anon, authenticated;
revoke all on function public.app_mark_attendance(text, text) from public, anon;
revoke all on function public.app_attendance_totals(date, date, uuid) from public, anon;
grant execute on function public.app_mark_attendance(text, text) to authenticated;
grant execute on function public.app_attendance_totals(date, date, uuid) to authenticated;

-- Deleting a person moves their work to the Super Admin. Rows that go away with the
-- person (attendance, notifications, chat presence) must not move.
create or replace function private.repoint_profile_references(target uuid, heir uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  ref record;
begin
  for ref in
    select
      cls.relname as table_name,
      att.attname as column_name,
      (
        att.attnotnull
        or exists (
          select 1
          from pg_constraint chk
          where chk.conrelid = con.conrelid
            and chk.contype = 'c'
            and att.attnum = any (chk.conkey)
        )
      ) as keep_value
    from pg_constraint con
    join pg_class cls on cls.oid = con.conrelid
    join pg_namespace nsp on nsp.oid = cls.relnamespace
    join pg_attribute att
      on att.attrelid = con.conrelid
     and att.attnum = con.conkey[1]
    where con.contype = 'f'
      and con.confdeltype <> 'c'
      and con.confrelid = 'public.app_profiles'::regclass
      and nsp.nspname = 'public'
      and array_length(con.conkey, 1) = 1
    order by cls.relname, att.attname
  loop
    if ref.keep_value then
      execute format(
        'update public.%I set %I = $1 where %I = $2',
        ref.table_name, ref.column_name, ref.column_name
      ) using heir, target;
    else
      execute format(
        'update public.%I set %I = null where %I = $1',
        ref.table_name, ref.column_name, ref.column_name
      ) using target;
    end if;
  end loop;
end;
$$;

revoke all on function private.repoint_profile_references(uuid, uuid) from public, anon, authenticated;
