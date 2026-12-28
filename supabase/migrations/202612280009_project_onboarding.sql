-- What someone new needs to start on a project: a guide with the rules, videos, documents and links.
-- Its files sit with the project's files, but only show on the Onboarding page.

create table public.app_work_onboarding (
  project_id uuid primary key references public.app_work_projects (id) on delete cascade,
  guide jsonb not null default '{"type": "doc", "content": [{"type": "paragraph"}]}'
    check (jsonb_typeof(guide) = 'object' and octet_length(guide::text) <= 1000000),
  links text not null default '' check (length(links) <= 20000),
  link_titles jsonb not null default '{}',
  -- Who saved the guide last. null while only links are here.
  updated_by uuid references public.app_profiles (id) on delete set null,
  updated_at timestamptz not null default clock_timestamp()
);

alter table public.app_work_onboarding enable row level security;
revoke all on public.app_work_onboarding from public, anon, authenticated;
grant select on public.app_work_onboarding to authenticated;

create policy "the team on a project reads its onboarding" on public.app_work_onboarding
  for select to authenticated using (private.sees_project(project_id));
create function private.edits_onboarding(project uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not coalesce((select private.can_change('projects')), false)
    or not coalesce(private.sees_project(project), false) then
    raise exception 'Only the team on this project can change this.' using errcode = '42501';
  end if;
end;
$$;

-- Gives back the time it was saved, or null when someone else saved it since "seen".
create function public.app_work_onboarding_guide(project uuid, new_guide jsonb, seen timestamptz)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  done timestamptz;
begin
  perform private.edits_onboarding(project);
  if seen is null then
    insert into public.app_work_onboarding (project_id, guide, updated_by)
    values (project, new_guide, auth.uid())
    on conflict (project_id) do update
      set guide = excluded.guide, updated_by = excluded.updated_by, updated_at = clock_timestamp()
      where public.app_work_onboarding.updated_by is null
    returning updated_at into done;
  else
    update public.app_work_onboarding o
    set guide = new_guide, updated_by = auth.uid(), updated_at = clock_timestamp()
    where o.project_id = project and o.updated_at = seen
    returning o.updated_at into done;
  end if;
  return done;
end;
$$;

create function public.app_work_onboarding_links(project uuid, new_links text, new_titles jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.edits_onboarding(project);
  insert into public.app_work_onboarding (project_id, links, link_titles)
  values (project, new_links, new_titles)
  on conflict (project_id) do update
    set links = excluded.links, link_titles = excluded.link_titles;
end;
$$;

alter table public.app_work_task_files
  add column onboarding boolean not null default false,
  add constraint app_work_task_files_onboarding_check check (not onboarding or project_id is not null);

drop function public.app_work_project_files_add(uuid, jsonb);

-- Adds files already uploaded to the person's own folder of the project.
create function public.app_work_project_files_add(
  project uuid, files jsonb, for_onboarding boolean default false
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  folder text := 'project/' || project || '/' || auth.uid() || '/';
  item jsonb;
  added int := 0;
begin
  if not coalesce((select private.can_change('projects')), false) then
    raise exception 'Only the team can add files.' using errcode = '42501';
  end if;
  if not coalesce(private.sees_project(project), false) then
    raise exception 'That project was not found.' using errcode = 'P0001';
  end if;
  if jsonb_typeof(files) is distinct from 'array' or jsonb_array_length(files) = 0 then
    raise exception 'Pick a file first.' using errcode = 'P0001';
  end if;
  if jsonb_array_length(files) > 20 then
    raise exception 'Add up to 20 files at a time.' using errcode = 'P0001';
  end if;

  for item in select value from jsonb_array_elements(files) loop
    if starts_with(item ->> 'path', folder) is not true or not exists (
      select 1 from storage.objects o
      where o.bucket_id = 'app-work-files' and o.name = item ->> 'path'
    ) then
      raise exception 'A file did not upload.' using errcode = 'P0001';
    end if;
    insert into public.app_work_task_files
      (project_id, onboarding, path, name, type, size, width, height, added_by, added_by_name)
    values (
      project,
      coalesce(for_onboarding, false),
      item ->> 'path',
      left(coalesce(nullif(btrim(item ->> 'name'), ''), 'File'), 200),
      left(coalesce(item ->> 'type', ''), 120),
      greatest(coalesce((item ->> 'size')::bigint, 0), 0),
      (item ->> 'width')::int,
      (item ->> 'height')::int,
      auth.uid(),
      coalesce(private.actor_name(), '')
    )
    on conflict (path) do nothing;
    if found then
      added := added + 1;
    end if;
  end loop;
  return added;
end;
$$;

revoke all on function
  public.app_work_project_files_add(uuid, jsonb, boolean),
  private.edits_onboarding(uuid),
  public.app_work_onboarding_guide(uuid, jsonb, timestamptz),
  public.app_work_onboarding_links(uuid, text, jsonb)
from public, anon, authenticated;
grant execute on function
  public.app_work_project_files_add(uuid, jsonb, boolean),
  public.app_work_onboarding_guide(uuid, jsonb, timestamptz),
  public.app_work_onboarding_links(uuid, text, jsonb)
to authenticated;
