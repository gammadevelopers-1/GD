-- Task people alerts (21 Dec 2026).
--
-- Whoever is given a task, made its manager, or added to its chat gets a bell
-- alert and a phone notification. The person who made the change is never told
-- (deliver_notification leaves them out), and names with no account get nothing.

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
      'task_chat',
      'task_people'
    )
  );

create or replace function private.app_work_tell_person(
  person uuid,
  task_number integer,
  task_title text,
  headline text,
  line text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  account uuid;
begin
  select p.profile_id into account
  from public.app_work_people p
  where p.id = person;

  if account is null then
    return;
  end if;

  perform private.deliver_notification(
    array[account],
    'task_people',
    left(headline || ': T-' || task_number || ' ' || task_title, 160),
    coalesce(private.actor_name(), 'Someone') || ' ' || line,
    '/tasks/' || task_number
  );
end;
$$;

create or replace function private.app_work_task_people_alert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.person_id is not null
    and (tg_op = 'INSERT' or new.person_id is distinct from old.person_id) then
    perform private.app_work_tell_person(
      new.person_id, new.number, new.title, 'Assigned to you', 'gave you this task'
    );
  end if;

  if new.manager_id is not null
    and new.manager_id is distinct from new.person_id
    and (tg_op = 'INSERT' or new.manager_id is distinct from old.manager_id) then
    perform private.app_work_tell_person(
      new.manager_id, new.number, new.title, 'You are the manager', 'made you the manager'
    );
  end if;

  return null;
end;
$$;

create trigger app_work_tasks_people_alert
  after insert or update of person_id, manager_id on public.app_work_tasks
  for each row execute function private.app_work_task_people_alert();

create or replace function private.app_work_chat_people_alert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  task_row record;
begin
  select t.number, t.title, t.person_id, t.manager_id
  into task_row
  from public.app_work_tasks t
  where t.id = new.task_id;

  if task_row.number is null
    or new.person_id = task_row.person_id
    or new.person_id = task_row.manager_id then
    return null;
  end if;

  perform private.app_work_tell_person(
    new.person_id, task_row.number, task_row.title, 'Added to the chat', 'added you to the chat'
  );
  return null;
end;
$$;

create trigger app_work_task_people_alert
  after insert on public.app_work_task_people
  for each row execute function private.app_work_chat_people_alert();

revoke all on function private.app_work_tell_person(uuid, integer, text, text, text)
  from public, anon, authenticated;
revoke all on function private.app_work_task_people_alert() from public, anon, authenticated;
revoke all on function private.app_work_chat_people_alert() from public, anon, authenticated;
