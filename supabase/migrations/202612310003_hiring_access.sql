-- Access to single hiring campaigns. A team member, or someone outside the
-- team (a client portal account), sees the applicants and CVs of the
-- campaigns they are given, and changes an applicant's status when allowed.
-- Making, editing, closing and deleting campaigns stays with the Hiring tab,
-- and so do the alerts for new applications.

create table public.app_hiring_access (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.app_hiring_campaigns (id) on delete cascade,
  profile_id uuid references public.app_profiles (id) on delete cascade,
  client_user_id uuid references public.app_client_users (id) on delete cascade,
  can_change boolean not null default false,
  granted_by uuid default auth.uid() references public.app_profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint app_hiring_access_one_person
    check (num_nonnulls(profile_id, client_user_id) = 1),
  constraint app_hiring_access_member_once unique (campaign_id, profile_id),
  constraint app_hiring_access_outside_once unique (campaign_id, client_user_id)
);

create index app_hiring_access_profile_idx
  on public.app_hiring_access (profile_id) where profile_id is not null;
create index app_hiring_access_client_idx
  on public.app_hiring_access (client_user_id) where client_user_id is not null;

-- What the signed-in person may do in one campaign through their own access:
-- 'write' (see and change status), 'read' (see), or null. A deactivated
-- team member or archived outside account gets nothing.
create function private.hiring_access_level(campaign uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when bool_or(a.can_change) then 'write'
    when count(*) > 0 then 'read'
  end
  from public.app_hiring_access a
  where a.campaign_id = campaign
    and (
      (
        a.profile_id = (select auth.uid())
        and exists (
          select 1 from public.app_profiles p
          where p.id = a.profile_id and p.is_active and p.archived_at is null
        )
      )
      or (
        a.client_user_id = (select auth.uid())
        and exists (
          select 1 from public.app_client_users c
          where c.id = a.client_user_id and c.archived_at is null
        )
      )
    );
$$;

revoke all on function private.hiring_access_level(uuid) from public, anon;
grant execute on function private.hiring_access_level(uuid) to authenticated;

create policy "Campaign access reads campaigns" on public.app_hiring_campaigns
  for select to authenticated
  using (private.hiring_access_level(id) is not null);

create policy "Campaign access reads applications" on public.app_hiring_applications
  for select to authenticated
  using (private.hiring_access_level(campaign_id) is not null);

-- Only the status column is granted for update, so this changes nothing else.
create policy "Campaign access changes applications" on public.app_hiring_applications
  for update to authenticated
  using (private.hiring_access_level(campaign_id) = 'write')
  with check (private.hiring_access_level(campaign_id) = 'write');

alter table public.app_hiring_access enable row level security;

create policy "Hiring tab and the person read access" on public.app_hiring_access
  for select to authenticated
  using (
    (select private.can_see('hiring'))
    or profile_id = (select auth.uid())
    or client_user_id = (select auth.uid())
  );
create policy "Hiring tab gives access" on public.app_hiring_access
  for insert to authenticated
  with check ((select private.can_change('hiring')));
create policy "Hiring tab changes access" on public.app_hiring_access
  for update to authenticated
  using ((select private.can_change('hiring')))
  with check ((select private.can_change('hiring')));
create policy "Hiring tab takes access away" on public.app_hiring_access
  for delete to authenticated
  using ((select private.can_change('hiring')));

revoke all on public.app_hiring_access from public, anon, authenticated;
grant select, delete on public.app_hiring_access to authenticated;
grant insert (campaign_id, profile_id, client_user_id, can_change)
  on public.app_hiring_access to authenticated;
grant update (can_change) on public.app_hiring_access to authenticated;

-- Who has access to a campaign, with names, for the Hiring tab.
create function public.app_hiring_access_list(campaign uuid)
returns table (
  id uuid,
  kind text,
  person_id uuid,
  full_name text,
  email text,
  can_change boolean,
  signed_in boolean,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    a.id,
    case when a.profile_id is not null then 'team' else 'outside' end,
    coalesce(a.profile_id, a.client_user_id),
    coalesce(p.full_name, nullif(c.full_name, ''), c.email),
    coalesce(p.email, c.email, ''),
    a.can_change,
    case when a.client_user_id is not null then c.activated_at is not null else true end,
    a.created_at
  from public.app_hiring_access a
  left join public.app_profiles p on p.id = a.profile_id
  left join public.app_client_users c on c.id = a.client_user_id
  where a.campaign_id = campaign
    and (select private.can_see('hiring'))
  order by a.created_at;
$$;

revoke all on function public.app_hiring_access_list(uuid) from public, anon;
grant execute on function public.app_hiring_access_list(uuid) to authenticated;
