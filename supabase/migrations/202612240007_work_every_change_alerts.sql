-- Every change to a task tells the other people on it (Ghulam, 24 Dec).
-- New: a second edit within 15 minutes, people added to or taken out of the
-- chat, someone taken off the task, and a deleted task.

-- The accounts to tell about a task. except_person already got their own alert.
create or replace function private.app_work_task_accounts(task uuid, except_person uuid default null)
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(a.id), array[]::uuid[])
  from public.app_work_tasks t
  join public.app_profiles a on a.is_active and a.archived_at is null
  where t.id = task
    and not exists (
      select 1 from public.app_work_people w
      where w.id = except_person and w.profile_id = a.id
    )
    and (
      exists (
        select 1 from public.app_work_people p
        where p.profile_id = a.id
          and (
            p.id = t.person_id
            or p.id = t.manager_id
            or exists (
              select 1 from public.app_work_task_people x
              where x.task_id = t.id and x.person_id = p.id
            )
          )
      )
      -- An owner who made the task or wrote in its chat.
      or (
        a.role = 'owner'
        and (
          a.id = t.created_by
          or exists (
            select 1 from public.app_work_task_messages m
            where m.task_id = t.id and m.author_id = a.id and m.activity is null
          )
        )
      )
    )
$$;

-- Edits are saved from a dialog now, so each save is one change with its own
-- line and alert. rewrite is not used any more.
create or replace function private.app_work_post_update(
  task uuid,
  what text,
  line text,
  rewrite boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform set_config('gd.work_update', 'on', true);
  insert into public.app_work_task_messages (task_id, body, activity)
  values (task, left(line, 4000), what);
  perform set_config('gd.work_update', '', true);
end;
$$;

create or replace function private.app_work_message_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  called uuid[] := private.chat_mentions(new.body);
  who text := coalesce(nullif(new.author_name, ''), 'Someone');
  words text := private.chat_preview(new.body, new.files);
  task_row record;
  recipients uuid[];
  headline text;
  link text;
begin
  -- app_work_chat_people_alert tells about people in the chat.
  if new.activity = 'people' then
    return null;
  end if;

  select t.number, t.title, t.person_id, t.manager_id
  into task_row
  from public.app_work_tasks t
  where t.id = new.task_id;

  headline := left('T-' || task_row.number || ' ' || task_row.title, 160);
  link := '/tasks/' || task_row.number;
  -- Whoever was just given the task or made manager has their own alert.
  recipients := private.app_work_task_accounts(
    new.task_id,
    case
      when new.activity = 'person' then task_row.person_id
      when new.activity = 'manager' and task_row.manager_id is distinct from task_row.person_id
        then task_row.manager_id
    end
  );

  if new.activity is not null then
    perform private.deliver_notification(
      recipients, 'task_chat', headline, left(who || ' ' || new.body, 600), link
    );
    return null;
  end if;

  perform private.deliver_notification(
    array(select unnest(recipients) intersect select unnest(called)),
    'task_chat', headline, left(who || ' mentioned you: ' || words, 600), link
  );
  perform private.deliver_notification(
    array(select unnest(recipients) except select unnest(called)),
    'task_chat', headline, left(who || ': ' || words, 600), link
  );
  return null;
end;
$$;

-- Tells someone they are off a task. They can not open it any more, so the
-- alert goes to the projects. Nothing if they are still on it another way.
create or replace function private.app_work_tell_off(
  task uuid,
  person uuid,
  task_number integer,
  task_title text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  account uuid;
begin
  select p.profile_id into account from public.app_work_people p where p.id = person;
  if account is null or account = any (private.app_work_task_accounts(task)) then
    return;
  end if;
  perform private.deliver_notification(
    array[account],
    'task_people',
    left('Taken off: T-' || task_number || ' ' || task_title, 160),
    coalesce(private.actor_name(), 'Someone') || ' took you off this task',
    '/tasks/projects'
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

  if tg_op = 'UPDATE' and auth.uid() is not null then
    if old.person_id is distinct from new.person_id then
      perform private.app_work_tell_off(new.id, old.person_id, new.number, new.title);
    end if;
    if old.manager_id is distinct from new.manager_id
      and old.manager_id is distinct from old.person_id then
      perform private.app_work_tell_off(new.id, old.manager_id, new.number, new.title);
    end if;
  end if;

  return null;
end;
$$;

create or replace function private.app_work_chat_people_alert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  row_task uuid := case when tg_op = 'INSERT' then new.task_id else old.task_id end;
  row_person uuid := case when tg_op = 'INSERT' then new.person_id else old.person_id end;
  task_row record;
begin
  select t.number, t.title, t.person_id, t.manager_id, t.created_by, t.created_at
  into task_row
  from public.app_work_tasks t
  where t.id = row_task;

  if task_row.number is null then
    return null;
  end if;

  if tg_op = 'INSERT' then
    if row_person is distinct from task_row.person_id
      and row_person is distinct from task_row.manager_id then
      perform private.app_work_tell_person(
        row_person, task_row.number, task_row.title, 'Added to the chat', 'added you to the chat'
      );
    end if;
  elsif auth.uid() is not null then
    perform private.app_work_tell_off(row_task, row_person, task_row.number, task_row.title);
  end if;

  -- The people picked while making the task are not news to the others.
  if auth.uid() is null
    or (
      task_row.created_by = auth.uid()
      and task_row.created_at > now() - interval '10 seconds'
    ) then
    return null;
  end if;

  perform private.deliver_notification(
    private.app_work_task_accounts(row_task, row_person),
    'task_chat',
    left('T-' || task_row.number || ' ' || task_row.title, 160),
    coalesce(private.actor_name(), 'Someone')
      || case when tg_op = 'INSERT' then ' added ' else ' removed ' end
      || private.app_work_person_name(row_person)
      || case when tg_op = 'INSERT' then ' to the chat' else ' from the chat' end,
    '/tasks/' || task_row.number
  );
  return null;
end;
$$;

drop trigger app_work_task_people_alert on public.app_work_task_people;
create trigger app_work_task_people_alert
  after insert or delete on public.app_work_task_people
  for each row execute function private.app_work_chat_people_alert();

create or replace function private.app_work_task_deleted_alert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null then
    perform private.deliver_notification(
      private.app_work_task_accounts(old.id),
      'task_people',
      left('Deleted: T-' || old.number || ' ' || old.title, 160),
      coalesce(private.actor_name(), 'Someone') || ' deleted this task',
      '/tasks/projects'
    );
  end if;
  -- Its older alerts lead nowhere now.
  update public.app_notifications n
  set read_at = now()
  where n.href = '/tasks/' || old.number and n.read_at is null;
  return old;
end;
$$;

create trigger app_work_tasks_deleted_alert
  before delete on public.app_work_tasks
  for each row execute function private.app_work_task_deleted_alert();

-- One phone alert per chat. Alerts that only lead to the projects stay apart.
create or replace function private.notice_tag(kind text, href text, id uuid)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when kind in ('team_chat', 'task_chat', 'task_people') and href <> '/tasks/projects' then href
    else id::text
  end
$$;

revoke all on function private.app_work_task_accounts(uuid, uuid) from public, anon, authenticated;
revoke all on function private.app_work_tell_off(uuid, uuid, integer, text) from public, anon, authenticated;
revoke all on function private.app_work_task_deleted_alert() from public, anon, authenticated;
