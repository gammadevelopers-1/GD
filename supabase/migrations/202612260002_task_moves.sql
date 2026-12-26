-- When each task changed its status. The performance report is worked out from this.

create table public.app_work_task_moves (
  id bigint generated always as identity primary key,
  task_id uuid not null references public.app_work_tasks (id) on delete cascade,
  -- Null for the status a task started with.
  from_status text,
  to_status text not null,
  moved_at timestamptz not null default now(),
  moved_by uuid references public.app_profiles (id) on delete set null
);
create index app_work_task_moves_task_idx on public.app_work_task_moves (task_id, moved_at);

alter table public.app_work_task_moves enable row level security;
create policy "owner reads task moves" on public.app_work_task_moves
  for select to authenticated using ((select private.is_owner()));
revoke all on public.app_work_task_moves from public, anon, authenticated;
grant select on public.app_work_task_moves to authenticated;

create function private.app_work_task_moved()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.app_work_task_moves (task_id, to_status, moved_by)
    select new.id, new.status, (select p.id from public.app_profiles p where p.id = auth.uid());
  elsif new.status is distinct from old.status then
    insert into public.app_work_task_moves (task_id, from_status, to_status, moved_by)
    select new.id, old.status, new.status,
      (select p.id from public.app_profiles p where p.id = auth.uid());
  end if;
  return null;
end;
$$;
revoke all on function private.app_work_task_moved() from public, anon, authenticated;

create trigger app_work_tasks_moved
  after insert or update of status on public.app_work_tasks
  for each row execute function private.app_work_task_moved();

-- Moves made before today, read from the "changed the status" lines in each task chat.
with known as (
  select s.status, private.app_work_status_label(s.status) as label
  from unnest(array['todo', 'in_progress', 'in_review', 'done', 'blocked']) as s (status)
), lines as (
  select m.task_id, f.status as from_status, t.status as to_status, m.created_at, m.author_id,
    row_number() over (partition by m.task_id order by m.created_at, m.id) as place
  from public.app_work_task_messages m
  join known f on starts_with(m.body, 'changed the status from ' || f.label || ' to ')
  join known t on m.body = 'changed the status from ' || f.label || ' to ' || t.label
  where m.activity = 'status'
), starts as (
  -- Only a task that was waiting in To do has a known start.
  select w.id as task_id, w.created_at, w.created_by
  from public.app_work_tasks w
  left join lines l on l.task_id = w.id and l.place = 1
  where coalesce(l.from_status, w.status) = 'todo'
)
insert into public.app_work_task_moves (task_id, from_status, to_status, moved_at, moved_by)
select a.task_id, a.from_status, a.to_status, a.moved_at, p.id
from (
  select task_id, null as from_status, 'todo' as to_status, created_at as moved_at, created_by as moved_by
  from starts
  union all
  select task_id, from_status, to_status, created_at, author_id from lines
) a
left join public.app_profiles p on p.id = a.moved_by
order by a.moved_at, a.from_status nulls first;

-- The hours of a working day, so nights do not count as work.
alter table public.app_people_settings
  add column day_starts time not null default '10:00',
  add column day_ends time not null default '19:00',
  add constraint app_people_settings_day_hours check (day_starts < day_ends);
grant update (day_starts, day_ends) on public.app_people_settings to authenticated;
