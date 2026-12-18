-- Follow ups belong to the action item they came from, and each action item has its own.
-- A reminder is now just an action item with a date.

alter table public.app_sales_steps drop constraint if exists app_sales_steps_kind_check;
update public.app_sales_steps set kind = 'task' where kind = 'reminder';
alter table public.app_sales_steps add constraint app_sales_steps_kind_check check (
  kind in ('task', 'follow_up') and (kind = 'follow_up') = (follow_number is not null)
);

drop function if exists public.app_sales_remind(uuid, date, text, uuid);

-- The column pointed at the step before. Now it points at the action item.
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'app_sales_steps' and column_name = 'after_step'
  ) then
    alter table public.app_sales_steps rename column after_step to for_step;
  end if;
end;
$$;

with recursive chain as (
  select s.id, s.for_step as top
  from public.app_sales_steps s
  where s.kind = 'follow_up' and s.for_step is not null
  union all
  select c.id, up.for_step
  from chain c
  join public.app_sales_steps up on up.id = c.top
  where up.kind = 'follow_up' and up.for_step is not null
)
update public.app_sales_steps s set for_step = c.top
from chain c
join public.app_sales_steps t on t.id = c.top and t.kind = 'task'
where c.id = s.id;

-- Ticking twice could plan the same follow up again. Keep the one that was done.
update public.app_sales_steps s set archived_at = now()
from (
  select x.id, row_number() over (
    partition by x.for_step, x.follow_number
    order by x.done_at is null, x.done_at desc, x.created_at desc
  ) as place
  from public.app_sales_steps x
  where x.kind = 'follow_up' and x.archived_at is null and x.for_step is not null
) d
where d.id = s.id and d.place > 1;

drop index if exists public.app_sales_steps_one_follow_up;
drop index if exists public.app_sales_steps_after_idx;

create unique index if not exists app_sales_steps_follow_once
  on public.app_sales_steps (for_step, follow_number)
  where kind = 'follow_up' and archived_at is null;

create unique index if not exists app_sales_steps_follow_open
  on public.app_sales_steps (for_step)
  where kind = 'follow_up' and done_at is null and archived_at is null;

create or replace function private.sales_step_json(s public.app_sales_steps)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', s.id, 'personId', s.person_id, 'meetingId', s.meeting_id,
    'title', s.title, 'side', s.side, 'ownerId', s.owner_id,
    'owner', private.sales_name(s.owner_id), 'dueOn', s.due_on,
    'doneAt', s.done_at, 'name', p.full_name, 'company', p.company,
    'kind', s.kind, 'number', s.follow_number, 'parentId', s.for_step,
    'parent', (select t.title from public.app_sales_steps t where t.id = s.for_step)
  )
  from public.app_sales_people p where p.id = s.person_id;
$$;

-- Plans the follow up that comes after a ticked step. Returns it, or null when there is none.
create or replace function private.sales_plan_follow_up(s public.app_sales_steps)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  top uuid := case when s.kind = 'follow_up' then s.for_step else s.id end;
  days integer[];
  n integer;
  today date := private.sales_today();
  due date;
  made public.app_sales_steps;
begin
  if top is null or s.side <> 'ours' or not exists (
    select 1 from public.app_sales_people p
    where p.id = s.person_id and p.archived_at is null and not private.sales_follow_ends(p.stage)
  ) or exists (
    select 1 from public.app_sales_steps x
    where x.for_step = top and x.kind = 'follow_up' and x.done_at is null and x.archived_at is null
  ) then
    return null;
  end if;

  -- Goes on from the last one, so ticking again never repeats a follow up.
  select coalesce(max(x.follow_number), 0) + 1 into n
  from public.app_sales_steps x
  where x.for_step = top and x.kind = 'follow_up' and x.archived_at is null;
  select x.follow_days into days from public.app_sales_settings x where x.id;
  if n > cardinality(days) then
    return null;
  end if;
  -- A late follow up pushes the next one back, so two never land close together.
  due := case
    when n = 1 then today + days[1]
    when s.kind = 'follow_up' then greatest(coalesce(s.due_on, today), today) + days[n] - days[n - 1]
    else today + days[n] - days[n - 1]
  end;

  insert into public.app_sales_steps
    (person_id, meeting_id, title, side, owner_id, due_on, created_by, kind, follow_number, for_step)
  values (s.person_id, s.meeting_id, 'Follow up ' || n, 'ours', coalesce(s.owner_id, (select auth.uid())), due,
    (select auth.uid()), 'follow_up', n, top)
  returning * into made;
  perform private.sales_log(made.person_id, 'step',
    made.title || ' planned for ' || to_char(made.due_on, 'DD Mon'), null, made.meeting_id);
  return private.sales_step_json(made);
end;
$$;

create or replace function public.app_sales_tick_step(target uuid, done boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.app_sales_steps;
  next jsonb;
begin
  perform private.require_sales();
  select * into s from public.app_sales_steps x where x.id = target and x.archived_at is null;
  if s.id is null then
    raise exception 'This action item is no longer here.' using errcode = 'P0001';
  end if;
  perform 1 from public.app_sales_people p where p.id = s.person_id for update;

  -- Opening a step again takes back the follow up that was waiting after it.
  if not done then
    update public.app_sales_steps x set archived_at = now()
    where x.for_step = coalesce(s.for_step, s.id) and x.kind = 'follow_up' and x.id <> target
      and x.done_at is null and x.archived_at is null
      and exists (select 1 from public.app_sales_steps y where y.id = target and y.done_at is not null);
  end if;

  update public.app_sales_steps x
  set done_at = case when done then now() end, done_by = case when done then (select auth.uid()) end
  where x.id = target and x.archived_at is null and (x.done_at is null) = done
  returning * into s;
  if s.id is null then
    return jsonb_build_object('next', null, 'last', false);
  end if;
  perform private.sales_log(s.person_id, 'step',
    left(case when done then 'Done: ' else 'Opened again: ' end || s.title, 300), null, s.meeting_id);
  if done then
    next := private.sales_plan_follow_up(s);
  end if;
  return jsonb_build_object('next', next, 'last', done and s.kind = 'follow_up' and next is null);
end;
$$;

-- An action item takes its follow ups with it.
create or replace function public.app_sales_remove_step(target uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.app_sales_steps;
begin
  perform private.require_sales();
  update public.app_sales_steps x set archived_at = now()
  where x.id = target and x.archived_at is null
  returning * into s;
  if s.id is null then
    return;
  end if;
  update public.app_sales_steps x set archived_at = now()
  where x.for_step = s.id and x.archived_at is null;
  perform private.sales_log(s.person_id, 'step',
    left(case when s.kind = 'follow_up' then 'Follow up' else 'Action item' end || ' removed: ' || s.title, 300),
    null, s.meeting_id);
end;
$$;
