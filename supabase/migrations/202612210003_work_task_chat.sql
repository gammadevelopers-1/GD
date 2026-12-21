-- Task chat (21 Dec 2026).
--
-- app_work_people.profile_id   which sign-in account a name belongs to
-- app_work_tasks.manager_id    every task has the person doing it and a manager
-- app_work_task_people         more people added to a task's chat
-- app_work_task_messages       one chat per task
--
-- Only the people on a task (doing it, its manager, added people) and owners
-- can read or write its chat. A new message goes to the bell and the phone of
-- everyone else on the task.

alter table public.app_work_people
  add column profile_id uuid unique references public.app_profiles (id) on delete set null;

alter table public.app_work_tasks
  add column manager_id uuid references public.app_work_people (id) on delete set null;
create index app_work_tasks_manager_idx on public.app_work_tasks (manager_id);

create table public.app_work_task_people (
  task_id uuid not null references public.app_work_tasks (id) on delete cascade,
  person_id uuid not null references public.app_work_people (id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (task_id, person_id)
);
create index app_work_task_people_person_idx on public.app_work_task_people (person_id);

create table public.app_work_task_messages (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.app_work_tasks (id) on delete cascade,
  author_id uuid default auth.uid() references public.app_profiles (id) on delete set null,
  author_name text not null default '',
  body text not null check (length(btrim(body)) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index app_work_task_messages_task_idx
  on public.app_work_task_messages (task_id, created_at);

-- Link the names that clearly match one account (the name is inside the
-- account name, spaces and case ignored). Owners link the rest from Tasks.
with names as (
  select p.id, regexp_replace(lower(p.name), '[^a-z]', '', 'g') as key
  from public.app_work_people p
  where p.profile_id is null
), matches as (
  select n.id as person_id, a.id as profile_id
  from names n
  join public.app_profiles a
    on a.is_active and a.archived_at is null
   and (
     regexp_replace(lower(a.full_name), '[^a-z]', '', 'g') like '%' || n.key || '%'
     or regexp_replace(lower(coalesce(a.display_name, '')), '[^a-z]', '', 'g') like '%' || n.key || '%'
   )
  where length(n.key) >= 4
), single as (
  select person_id, min(profile_id::text)::uuid as profile_id
  from matches
  group by person_id
  having count(distinct profile_id) = 1
), clean as (
  select s.* from single s
  where (select count(*) from single o where o.profile_id = s.profile_id) = 1
    and not exists (
      select 1 from public.app_work_people taken where taken.profile_id = s.profile_id
    )
)
update public.app_work_people p
set profile_id = c.profile_id
from clean c
where p.id = c.person_id;

-- Who is on a task --------------------------------------------------------------

create or replace function private.on_work_task(task uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select private.is_owner()), false)
    or (
      (select private.current_app_role()) is not null
      and exists (
        select 1
        from public.app_work_people p
        join public.app_work_tasks t on t.id = on_work_task.task
        where p.profile_id = (select auth.uid())
          and (
            t.person_id = p.id
            or t.manager_id = p.id
            or exists (
              select 1 from public.app_work_task_people x
              where x.task_id = t.id and x.person_id = p.id
            )
          )
      )
    )
$$;

revoke all on function private.on_work_task(uuid) from public, anon;
grant execute on function private.on_work_task(uuid) to authenticated;

-- Access ------------------------------------------------------------------------

alter table public.app_work_task_people enable row level security;
alter table public.app_work_task_messages enable row level security;

revoke all on public.app_work_task_people, public.app_work_task_messages
  from public, anon, authenticated;

grant select, insert, delete on public.app_work_task_people to authenticated;
grant select, insert on public.app_work_task_messages to authenticated;

create policy "team reads task people" on public.app_work_task_people
  for select to authenticated
  using ((select private.current_app_role()) is not null);
create policy "team adds task people" on public.app_work_task_people
  for insert to authenticated
  with check ((select private.current_app_role()) is not null);
create policy "team removes task people" on public.app_work_task_people
  for delete to authenticated
  using ((select private.current_app_role()) is not null);

create policy "people on the task read its chat" on public.app_work_task_messages
  for select to authenticated
  using ((select private.on_work_task(task_id)));
create policy "people on the task write in its chat" on public.app_work_task_messages
  for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and (select private.on_work_task(task_id))
  );

-- The sender, their name and the time always come from the server.
create or replace function private.app_work_message_stamp()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.author_id := auth.uid();
  new.author_name := coalesce(private.actor_name(), '');
  new.created_at := now();
  return new;
end;
$$;

create trigger app_work_task_messages_stamp
  before insert on public.app_work_task_messages
  for each row execute function private.app_work_message_stamp();

-- Alerts ------------------------------------------------------------------------

alter table public.app_notifications
  drop constraint if exists app_notifications_kind_known;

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
      'task_chat'
    )
  );

create or replace function private.app_work_message_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  task_row record;
  recipients uuid[];
begin
  select t.number, t.title, t.person_id, t.manager_id
  into task_row
  from public.app_work_tasks t
  where t.id = new.task_id;

  select coalesce(array_agg(distinct p.profile_id), array[]::uuid[])
  into recipients
  from public.app_work_people p
  where p.profile_id is not null
    and (
      p.id = task_row.person_id
      or p.id = task_row.manager_id
      or exists (
        select 1 from public.app_work_task_people x
        where x.task_id = new.task_id and x.person_id = p.id
      )
    );

  -- deliver_notification already leaves out the sender.
  perform private.deliver_notification(
    recipients,
    'task_chat',
    left('T-' || task_row.number || ' ' || task_row.title, 160),
    left(coalesce(nullif(new.author_name, ''), 'Someone') || ': ' || new.body, 600),
    '/tasks/' || task_row.number
  );
  return null;
end;
$$;

create trigger app_work_task_messages_notify
  after insert on public.app_work_task_messages
  for each row execute function private.app_work_message_notify();

revoke all on function private.app_work_message_stamp() from public, anon, authenticated;
revoke all on function private.app_work_message_notify() from public, anon, authenticated;

-- Owners link a name to an account (null clears it) -----------------------------

create or replace function public.app_work_person_link(person uuid, profile uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not coalesce((select private.is_owner()), false) then
    raise exception 'Only owners can do this.' using errcode = '42501';
  end if;
  if profile is not null and not exists (
    select 1 from public.app_profiles a where a.id = profile
  ) then
    raise exception 'That account was not found.' using errcode = 'P0001';
  end if;

  update public.app_work_people p
  set profile_id = null
  where p.profile_id = profile and p.id <> person;

  update public.app_work_people p
  set profile_id = profile
  where p.id = person;
end;
$$;

revoke all on function public.app_work_person_link(uuid, uuid) from public, anon;
grant execute on function public.app_work_person_link(uuid, uuid) to authenticated;
