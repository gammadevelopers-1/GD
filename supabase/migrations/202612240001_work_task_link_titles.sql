-- A title for each link on a task (Ghulam, 24 Dec).
--
-- link_titles maps a link to the title someone gave it:
--   {"https://kutshot.com/abc": "Login bug walkthrough"}
-- It covers the task's video link and its other links. A link with no title
-- shows the site's name instead.
--
-- The chat line for a link now carries its title: "added a link: Title (url)".
-- Giving a link a title, or changing it, posts "renamed a link: Title (url)".

alter table public.app_work_tasks
  add column if not exists link_titles jsonb not null default '{}'::jsonb;

alter table public.app_work_tasks
  drop constraint if exists app_work_tasks_link_titles_object;
alter table public.app_work_tasks
  add constraint app_work_tasks_link_titles_object
  check (jsonb_typeof(link_titles) = 'object');

-- "Title (url)" when the link has a title, else just the url.
create or replace function private.app_work_link_words(link text, titles jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when nullif(btrim(coalesce(titles ->> link, '')), '') is null then link
    else btrim(titles ->> link) || ' (' || link || ')'
  end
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
  old_titles jsonb := coalesce(old.link_titles, '{}'::jsonb);
  new_titles jsonb := coalesce(new.link_titles, '{}'::jsonb);
  old_links text[];
  new_links text[];
  link text;
  old_name text;
  new_name text;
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
      case
        when new_video is null then
          'removed the video: ' || private.app_work_link_words(old_video, old_titles)
        else 'put up a video: ' || private.app_work_link_words(new_video, new_titles)
      end,
      false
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
      perform private.app_work_post_update(
        new.id, 'links', 'added a link: ' || private.app_work_link_words(link, new_titles), false
      );
    end if;
  end loop;
  foreach link in array old_links loop
    if not link = any (new_links) then
      perform private.app_work_post_update(
        new.id, 'links', 'removed a link: ' || private.app_work_link_words(link, old_titles), false
      );
    end if;
  end loop;

  -- A link that stayed but got a new title (the video included).
  foreach link in array (
    array(select unnest(new_links) intersect select unnest(old_links))
    || case when new_video is not null and new_video = old_video then array[new_video] else array[]::text[] end
  ) loop
    old_name := nullif(btrim(coalesce(old_titles ->> link, '')), '');
    new_name := nullif(btrim(coalesce(new_titles ->> link, '')), '');
    if new_name is distinct from old_name then
      perform private.app_work_post_update(
        new.id,
        case when link = new_video then 'video' else 'links' end,
        case
          when new_name is null then 'took the title off a link: ' || link
          else 'renamed a link: ' || new_name || ' (' || link || ')'
        end,
        false
      );
    end if;
  end loop;

  return null;
end;
$$;

revoke all on function private.app_work_link_words(text, jsonb) from public, anon, authenticated;
