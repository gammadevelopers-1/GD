-- Task updates in the task chat (23 Dec 2026).
--
-- Every change to a task (status, date, who is doing it, manager, project,
-- title, description, video, links, people in the chat) posts a short line in
-- that task's chat, such as "Ghulam changed the status from To do to Done".
-- The people on the task get it on the bell and the phone, like a message.
--
-- app_work_task_messages.activity   null for a message; for an update line,
--                                   what changed. Only these triggers can set it.
--
-- Typing in the title, description or video box saves many times, so a second
-- change of the same kind by the same person within 15 minutes rewrites their
-- last line (when no one else wrote in between) instead of adding one, and
-- does not alert anyone again.
-- Changes made with no signed-in person (scripts, the SQL editor) post nothing.

alter table public.app_work_task_messages
  add column activity text
  check (
    activity is null or activity in (
      'status', 'date', 'person', 'manager', 'project',
      'title', 'description', 'video', 'links', 'people'
    )
  );

-- Only a trigger may write an update line. A message sent through the API is
-- always a plain message, and an update line can not be edited (only deleted).
create or replace function private.app_work_activity_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if pg_trigger_depth() <= 1 then
    if tg_op = 'INSERT' then
      new.activity := null;
    elsif old.activity is not null and new.body is distinct from old.body
      and new.deleted_at is null then
      raise exception 'That message can not be edited.' using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;

create trigger app_work_task_messages_activity_guard
  before insert or update on public.app_work_task_messages
  for each row execute function private.app_work_activity_guard();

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
declare
  latest record;
begin
  -- Rewrite this person's last line of the same kind, if nothing but their
  -- own update lines came after it.
  if rewrite then
    select m.id, m.created_at
    into latest
    from public.app_work_task_messages m
    where m.task_id = task
      and m.activity = what
      and m.author_id = auth.uid()
      and m.deleted_at is null
      and m.created_at > now() - interval '15 minutes'
    order by m.created_at desc
    limit 1;

    if latest.id is not null and not exists (
      select 1
      from public.app_work_task_messages o
      where o.task_id = task
        and o.created_at > latest.created_at
        and (o.activity is null or o.author_id is distinct from auth.uid())
    ) then
      update public.app_work_task_messages m
      set body = left(line, 4000), changed_at = clock_timestamp()
      where m.id = latest.id;
      return;
    end if;
  end if;

  insert into public.app_work_task_messages (task_id, body, activity)
  values (task, left(line, 4000), what);
end;
$$;

create or replace function private.app_work_status_label(status text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case status
    when 'todo' then 'To do'
    when 'in_progress' then 'In progress'
    when 'in_review' then 'In review'
    when 'done' then 'Done'
    when 'blocked' then 'Blocked'
    else coalesce(status, 'none')
  end
$$;

create or replace function private.app_work_person_name(person uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select p.name from public.app_work_people p where p.id = person), 'someone')
$$;

create or replace function private.app_work_task_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  old_video text := nullif(btrim(coalesce(old.video_url, '')), '');
  new_video text := nullif(btrim(coalesce(new.video_url, '')), '');
  old_text text := btrim(coalesce(old.description, ''));
  new_text text := btrim(coalesce(new.description, ''));
  old_links text[];
  new_links text[];
  link text;
begin
  if auth.uid() is null then
    return null;
  end if;

  if new.status is distinct from old.status then
    perform private.app_work_post_update(
      new.id, 'status',
      'changed the status from ' || private.app_work_status_label(old.status)
        || ' to ' || private.app_work_status_label(new.status),
      false
    );
  end if;

  if new.task_date is distinct from old.task_date then
    perform private.app_work_post_update(
      new.id, 'date',
      'moved the date from ' || to_char(old.task_date, 'Dy FMDD Mon')
        || ' to ' || to_char(new.task_date, 'Dy FMDD Mon'),
      false
    );
  end if;

  if new.person_id is distinct from old.person_id then
    perform private.app_work_post_update(
      new.id, 'person',
      case
        when new.person_id is null then
          'took ' || private.app_work_person_name(old.person_id) || ' off the task'
        else 'assigned the task to ' || private.app_work_person_name(new.person_id)
      end,
      false
    );
  end if;

  if new.manager_id is distinct from old.manager_id then
    perform private.app_work_post_update(
      new.id, 'manager',
      case
        when new.manager_id is null then
          'removed ' || private.app_work_person_name(old.manager_id) || ' as the manager'
        else 'made ' || private.app_work_person_name(new.manager_id) || ' the manager'
      end,
      false
    );
  end if;

  if new.project_id is distinct from old.project_id then
    perform private.app_work_post_update(
      new.id, 'project',
      case
        when new.project_id is null then
          'took the task out of ' || coalesce(
            (select p.name from public.app_work_projects p where p.id = old.project_id),
            'its project'
          )
        else 'moved the task to ' || coalesce(
          (select p.name from public.app_work_projects p where p.id = new.project_id),
          'another project'
        )
      end,
      false
    );
  end if;

  if btrim(new.title) is distinct from btrim(old.title) then
    perform private.app_work_post_update(
      new.id, 'title', 'renamed the task to "' || btrim(new.title) || '"', true
    );
  end if;

  if new_text is distinct from old_text then
    perform private.app_work_post_update(
      new.id, 'description',
      case when new_text = '' then 'cleared the description' else 'updated the description' end,
      true
    );
  end if;

  if new_video is distinct from old_video then
    perform private.app_work_post_update(
      new.id, 'video',
      case when new_video is null then 'removed the video' else 'put up a video: ' || new_video end,
      true
    );
  end if;

  old_links := array(
    select btrim(line) from regexp_split_to_table(coalesce(old.links, ''), '\r?\n') as line
    where btrim(line) <> ''
  );
  new_links := array(
    select btrim(line) from regexp_split_to_table(coalesce(new.links, ''), '\r?\n') as line
    where btrim(line) <> ''
  );
  foreach link in array new_links loop
    if not link = any (old_links) then
      perform private.app_work_post_update(new.id, 'links', 'added a link: ' || link, false);
    end if;
  end loop;
  foreach link in array old_links loop
    if not link = any (new_links) then
      perform private.app_work_post_update(new.id, 'links', 'removed a link: ' || link, false);
    end if;
  end loop;

  return null;
end;
$$;

create trigger app_work_tasks_activity
  after update on public.app_work_tasks
  for each row execute function private.app_work_task_activity();

-- People added to or taken out of a task's chat.
create or replace function private.app_work_chat_people_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  row_task uuid := case when tg_op = 'INSERT' then new.task_id else old.task_id end;
  row_person uuid := case when tg_op = 'INSERT' then new.person_id else old.person_id end;
begin
  -- Nothing when no one is signed in, or when the whole task is being deleted.
  if auth.uid() is null
    or not exists (select 1 from public.app_work_tasks t where t.id = row_task) then
    return null;
  end if;

  perform private.app_work_post_update(
    row_task, 'people',
    case
      when tg_op = 'INSERT' then
        'added ' || private.app_work_person_name(row_person) || ' to the chat'
      else 'removed ' || private.app_work_person_name(row_person) || ' from the chat'
    end,
    false
  );
  return null;
end;
$$;

create trigger app_work_task_people_activity
  after insert or delete on public.app_work_task_people
  for each row execute function private.app_work_chat_people_activity();

-- Alerts: an update line reads "Ghulam changed the status ...". Whoever was just
-- given the task or made its manager already gets their own alert, and people
-- added to the chat are told by app_work_chat_people_alert, so they are not told twice.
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
  told_already uuid;
begin
  if new.activity = 'people' then
    return null;
  end if;

  select t.number, t.title, t.person_id, t.manager_id
  into task_row
  from public.app_work_tasks t
  where t.id = new.task_id;

  if new.activity = 'person' then
    told_already := task_row.person_id;
  elsif new.activity = 'manager' then
    told_already := task_row.manager_id;
  end if;

  select coalesce(array_agg(distinct p.profile_id), array[]::uuid[])
  into recipients
  from public.app_work_people p
  where p.profile_id is not null
    and p.id is distinct from told_already
    and (
      p.id = task_row.person_id
      or p.id = task_row.manager_id
      or exists (
        select 1 from public.app_work_task_people x
        where x.task_id = new.task_id and x.person_id = p.id
      )
    );

  if new.activity is not null then
    perform private.deliver_notification(
      recipients,
      'task_chat',
      left('T-' || task_row.number || ' ' || task_row.title, 160),
      left(who || ' ' || new.body, 600),
      '/tasks/' || task_row.number
    );
    return null;
  end if;

  perform private.deliver_notification(
    array(select unnest(recipients) intersect select unnest(called)),
    'task_chat',
    left('T-' || task_row.number || ' ' || task_row.title, 160),
    left(who || ' mentioned you: ' || words, 600),
    '/tasks/' || task_row.number
  );
  perform private.deliver_notification(
    array(select unnest(recipients) except select unnest(called)),
    'task_chat',
    left('T-' || task_row.number || ' ' || task_row.title, 160),
    left(who || ': ' || words, 600),
    '/tasks/' || task_row.number
  );
  return null;
end;
$$;

revoke all on function private.app_work_activity_guard() from public, anon, authenticated;
revoke all on function private.app_work_post_update(uuid, text, text, boolean) from public, anon, authenticated;
revoke all on function private.app_work_status_label(text) from public, anon, authenticated;
revoke all on function private.app_work_person_name(uuid) from public, anon, authenticated;
revoke all on function private.app_work_task_activity() from public, anon, authenticated;
revoke all on function private.app_work_chat_people_activity() from public, anon, authenticated;
revoke all on function private.app_work_message_notify() from public, anon, authenticated;
