-- Every project has a short ID and counts its own tasks: DT-1, DT-2.
-- The number in a task's link (/tasks/57) stays as it is.

alter table public.app_work_projects add column code text;
alter table public.app_work_tasks add column project_number integer;

create table private.app_work_counts (
  project_id uuid primary key references public.app_work_projects (id) on delete cascade,
  last_number integer not null
);
revoke all on private.app_work_counts from public, anon, authenticated;

-- "Drive247" is DT. When DT is taken: DRT, then DRIT, then DT2.
create function private.work_free_code(project_name text, own uuid default null)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  letters text := regexp_replace(upper(coalesce(project_name, '')), '[^A-Z]', '', 'g');
  wanted text;
  turn integer := 0;
begin
  if letters = '' then
    letters := 'P';
  end if;
  loop
    turn := turn + 1;
    wanted := case when turn <= 4 then left(letters, turn) || 'T'
      else left(letters, 1) || 'T' || (turn - 3) end;
    if not exists (
      select 1 from public.app_work_projects p
      where p.code = wanted and p.id is distinct from own
    ) then
      return wanted;
    end if;
  end loop;
end;
$$;

alter table public.app_work_projects disable trigger user;
do $$
declare
  project record;
begin
  for project in select p.id, p.name from public.app_work_projects p order by p.created_at, p.name loop
    update public.app_work_projects p
    set code = private.work_free_code(project.name, project.id)
    where p.id = project.id;
  end loop;
end;
$$;
alter table public.app_work_projects enable trigger user;

-- Numbering the old tasks is not a change anyone made.
alter table public.app_work_tasks disable trigger user;
update public.app_work_tasks t
set project_number = n.place
from (
  select x.id, row_number() over (partition by x.project_id order by x.number) as place
  from public.app_work_tasks x
  where x.project_id is not null
) n
where n.id = t.id;
alter table public.app_work_tasks enable trigger user;

insert into private.app_work_counts (project_id, last_number)
select t.project_id, max(t.project_number)
from public.app_work_tasks t
where t.project_id is not null
group by t.project_id;

-- T- is for tasks without a project.
alter table public.app_work_projects
  alter column code set not null,
  add constraint app_work_projects_code_shape check (code ~ '^[A-Z][A-Z0-9]{0,5}$' and code <> 'T'),
  add constraint app_work_projects_code_key unique (code);
create unique index app_work_tasks_code_idx
  on public.app_work_tasks (project_id, project_number) where project_id is not null;

create function private.app_work_project_code()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.code := upper(btrim(coalesce(new.code, '')));
  if new.code = '' then
    new.code := private.work_free_code(new.name, new.id);
  end if;
  return new;
end;
$$;
create trigger app_work_project_code
  before insert or update of code on public.app_work_projects
  for each row execute function private.app_work_project_code();

-- The number is given here, never by the app. A moved task gets the next one of its new project.
create function private.app_work_task_number()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.project_id is not distinct from old.project_id then
    new.project_number := old.project_number;
  elsif new.project_id is null then
    new.project_number := null;
  else
    insert into private.app_work_counts as c (project_id, last_number)
    values (new.project_id, 1)
    on conflict (project_id) do update set last_number = c.last_number + 1
    returning c.last_number into new.project_number;
  end if;
  return new;
end;
$$;
create trigger app_work_task_number
  before insert or update on public.app_work_tasks
  for each row execute function private.app_work_task_number();

create function private.work_code(project uuid, project_number integer, number integer)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select p.code || '-' || work_code.project_number
     from public.app_work_projects p
     where p.id = work_code.project),
    'T-' || work_code.number
  )
$$;

create function private.work_task_code(task_number integer)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select private.work_code(t.project_id, t.project_number, t.number)
     from public.app_work_tasks t
     where t.number = work_task_code.task_number),
    'T-' || work_task_code.task_number
  )
$$;

revoke all on function
  private.work_free_code(text, uuid),
  private.app_work_project_code(),
  private.app_work_task_number(),
  private.work_code(uuid, integer, integer),
  private.work_task_code(integer)
from public, anon, authenticated;

-- The alerts say the same ID as the screens.
create or replace function pg_temp.swap(fn regprocedure, old_text text, new_text text)
returns void
language plpgsql
as $$
declare
  code text := pg_get_functiondef(fn);
begin
  if position(old_text in code) = 0 then
    raise exception 'Nothing to change in %: %', fn, old_text;
  end if;
  execute replace(code, old_text, new_text);
end;
$$;

do $$
begin
  perform pg_temp.swap('private.app_work_message_notify()',
    '''T-'' || task_row.number', 'private.work_task_code(task_row.number)');
  perform pg_temp.swap('private.app_work_chat_people_alert()',
    '''T-'' || task_row.number', 'private.work_task_code(task_row.number)');
  perform pg_temp.swap('private.app_work_tell_person(uuid, integer, text, text, text)',
    ': T-'' || task_number', ': '' || private.work_task_code(task_number)');
  perform pg_temp.swap('private.app_work_tell_off(uuid, uuid, integer, text)',
    ': T-'' || task_number', ': '' || private.work_task_code(task_number)');
  perform pg_temp.swap('private.app_work_task_deleted_alert()',
    ': T-'' || old.number', ': '' || private.work_code(old.project_id, old.project_number, old.number)');
end;
$$;
