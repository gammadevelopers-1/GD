-- Whoever made a task can delete it too, not only owners.

drop policy if exists "owners delete tasks" on public.app_work_tasks;

create policy "owners and makers delete tasks" on public.app_work_tasks
  for delete to authenticated
  using (
    (select private.is_owner())
    or (
      created_by = (select auth.uid())
      and (select private.current_app_role()) is not null
    )
  );
