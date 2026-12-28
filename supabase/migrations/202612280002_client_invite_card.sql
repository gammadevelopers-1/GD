-- The client's name and their project's name and logo, for the page where they set a password.
-- Nobody is signed in there. The account id is only in the invite link, as in app_client_link_state.

create function public.app_client_invite_card(target uuid, project uuid default null)
returns table (full_name text, project_name text, logo_path text, logo_dark_path text)
language sql
stable
security definer
set search_path = ''
as $$
  select a.full_name, p.name, p.logo_path, p.logo_dark_path
  from public.app_client_users a
  join public.app_work_project_clients c on c.client_id = a.id
  join public.app_work_projects p on p.id = c.project_id
  where a.id = target and a.archived_at is null
  order by (p.id = project) is true desc, c.added_at desc
  limit 1
$$;

revoke all on function public.app_client_invite_card(uuid, uuid) from public;
grant execute on function public.app_client_invite_card(uuid, uuid) to anon, authenticated;
