-- Resources on a task follow tab access (24 Dec), like the rest of Tasks since
-- 202612230002_team_tab_access: seeing files needs the Projects tab, adding or
-- removing files and changing a task's keys needs to be able to change it.
-- Until now these checked only "is on the team" (202612230006).

alter policy "work_files_select" on storage.objects
  using (
    bucket_id = 'app-work-files'
    and (select private.can_see('projects'))
  );

alter policy "work_files_insert" on storage.objects
  with check (
    bucket_id = 'app-work-files'
    and (select private.can_change('projects'))
    and (string_to_array(name, '/'))[1] = 'task'
    and (string_to_array(name, '/'))[3] = (select auth.uid())::text
  );

alter policy "team reads task files" on public.app_work_task_files
  using ((select private.can_see('projects')));

-- Changes the "who can do this" line inside functions that are otherwise the same.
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
declare
  stranger constant text := 'if (select private.current_app_role()) is null then';
  cannot_change constant text := 'if not (select private.can_change(''projects'')) then';
begin
  perform pg_temp.swap('public.app_work_task_files_add(uuid, jsonb)', stranger, cannot_change);
  perform pg_temp.swap('public.app_work_task_file_delete(uuid)', stranger, cannot_change);
  perform pg_temp.swap(
    'public.app_work_task_secret_save(uuid, uuid, text, text)',
    'if not coalesce(private.on_work_task(task), false) then',
    'if not coalesce(private.on_work_task(task), false)
    or not (select private.can_change(''projects'')) then'
  );
end;
$$;
