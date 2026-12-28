-- The read rule hid a removed row from the person removing it, so the change was refused.
create policy documents_removed_select on public.app_documents for select to authenticated
  using ((select private.has_active_account()) and (select private.runs_tab('employees')));

create policy env_groups_removed_select on public.app_env_groups for select to authenticated
  using (
    (select private.has_active_account())
    and (
      (select private.is_owner())
      or (kind = 'personal' and owner_profile_id = (select auth.uid()))
    )
  );
