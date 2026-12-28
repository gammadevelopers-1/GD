-- An announcement goes to picked people, team or clients, and shows between two days.

create function private.today()
returns date
language sql
stable
set search_path = ''
as $$ select (now() at time zone 'Asia/Karachi')::date $$;
revoke all on function private.today() from public, anon;
grant execute on function private.today() to authenticated;

alter table public.app_announcements
  add column for_team boolean not null default true,
  add column for_clients boolean not null default false,
  -- Picked one by one, team or clients.
  add column people uuid[] not null default '{}',
  add column starts_on date not null default private.today(),
  -- null: shows for 30 days.
  add column ends_on date,
  add column edited_at timestamptz,
  add constraint app_announcements_days check (ends_on is null or ends_on >= starts_on),
  add constraint app_announcements_someone check (for_team or for_clients or cardinality(people) > 0);

alter table public.app_announcements disable trigger user;
update public.app_announcements set starts_on = (created_at at time zone 'Asia/Karachi')::date where true;
alter table public.app_announcements enable trigger user;

-- A client can have read one too.
alter table public.app_announcement_reads
  drop constraint app_announcement_reads_profile_id_fkey,
  add constraint app_announcement_reads_profile_id_fkey
    foreign key (profile_id) references auth.users (id) on delete cascade;

-- Everyone it goes to. A client counts once they are on a project.
create function private.announcement_people(a public.app_announcements)
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(x.id), '{}') from (
    select p.id from public.app_profiles p
    where p.is_active and p.archived_at is null and (a.for_team or p.id = any (a.people))
    union
    select u.id from public.app_client_users u
    where u.archived_at is null and (
      u.id = any (a.people)
      or (a.for_clients and exists (
        select 1 from public.app_work_project_clients c where c.client_id = u.id
      ))
    )
  ) x
$$;

create function private.shows_announcement(a public.app_announcements)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.today() >= a.starts_on
    and private.today() <= coalesce(a.ends_on, a.starts_on + 30)
    and (select auth.uid()) = any (private.announcement_people(a))
$$;

drop policy "team reads announcements" on public.app_announcements;
create policy "the people it is for read announcements" on public.app_announcements
  for select to authenticated using (
    (select private.is_owner())
    or ((select private.has_active_account())
      and (for_team or (select auth.uid()) = any (people)))
    or ((select private.is_client_account()) and private.shows_announcement(app_announcements))
  );

create function private.announcement_tell(a public.app_announcements, accounts uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.deliver_notification(
    accounts, 'announcement', 'Announcement', left(a.body, 600), '/announcements#' || a.id
  );
  perform private.tell_clients(
    accounts, 'announcement', 'Announcement', left(a.body, 600), '/portal#' || a.id
  );
end;
$$;

create or replace function private.app_announcement_added()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.app_announcement_reads (announcement_id, profile_id)
  select new.id, p.id from public.app_profiles p where p.id = new.created_by;
  perform private.announcement_tell(new, private.announcement_people(new));
  return null;
end;
$$;

create or replace function private.app_announcement_gone()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.app_notifications n
  where n.kind = 'announcement' and n.href in ('/announcements#' || old.id, '/portal#' || old.id);
  return null;
end;
$$;

-- Adds or changes one. Gives back who has to get the email: everyone the first time,
-- after that only the people who were added.
create function public.app_announcement_save(
  target uuid, new_body text, team boolean, clients boolean,
  accounts uuid[], first_day date, last_day date
)
returns table (email text, client boolean)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  a public.app_announcements;
  had uuid[] := '{}';
  fresh uuid[];
begin
  if not (select private.is_owner()) then
    raise exception 'Only a Super Admin can do this.' using errcode = '42501';
  end if;
  if not (team or clients or cardinality(coalesce(accounts, '{}')) > 0) then
    raise exception 'Pick who gets it.' using errcode = 'P0001';
  end if;
  if last_day < first_day then
    raise exception 'The last day is before the first day.' using errcode = 'P0001';
  end if;
  if target is null then
    insert into public.app_announcements
      (body, for_team, for_clients, people, starts_on, ends_on, created_by)
    values (new_body, team, clients, coalesce(accounts, '{}'), first_day, last_day, auth.uid())
    returning * into a;
  else
    select * into a from public.app_announcements x where x.id = target for update;
    if a.id is null then
      raise exception 'That announcement was not found.' using errcode = 'P0001';
    end if;
    had := private.announcement_people(a);
    update public.app_announcements x
    set body = new_body, for_team = team, for_clients = clients,
        people = coalesce(accounts, '{}'), starts_on = first_day, ends_on = last_day,
        edited_at = now()
    where x.id = target
    returning x.* into a;
    update public.app_notifications n set body = left(a.body, 600)
    where n.kind = 'announcement' and n.href in ('/announcements#' || a.id, '/portal#' || a.id);
    -- Someone taken off does not keep the alert.
    delete from public.app_notifications n
    where n.kind = 'announcement' and n.href in ('/announcements#' || a.id, '/portal#' || a.id)
      and not (n.profile_id = any (private.announcement_people(a)));
  end if;
  fresh := array(
    select x from unnest(private.announcement_people(a)) x where not (x = any (had))
  );
  if target is not null then
    perform private.announcement_tell(a, fresh);
  end if;
  return query
    -- Not every profile has an email on it, the login always does.
    select coalesce(p.email, u.email)::text, false
    from public.app_profiles p join auth.users u on u.id = p.id
    where p.id = any (fresh) and p.id <> auth.uid() and coalesce(p.email, u.email) is not null
    union all
    select u.email::text, true from public.app_client_users u where u.id = any (fresh);
end;
$$;

create or replace function public.app_announcements_new()
returns table (id uuid, body text)
language sql
stable
security definer
set search_path = ''
as $$
  select a.id, a.body
  from public.app_announcements a
  join public.app_profiles me on me.id = (select auth.uid())
  where me.is_active and me.archived_at is null
    and private.shows_announcement(a)
    and a.created_at > me.created_at
    and not exists (
      select 1 from public.app_announcement_reads r
      where r.announcement_id = a.id and r.profile_id = me.id
    )
  order by a.created_at desc
$$;

-- What is on someone's dashboard today, read or not.
create function public.app_announcements_today()
returns table (id uuid, body text)
language sql
stable
security definer
set search_path = ''
as $$
  select a.id, a.body
  from public.app_announcements a
  where ((select private.has_active_account()) or (select private.is_client_account()))
    and private.shows_announcement(a)
  order by a.created_at desc
$$;

-- Null reads them all.
create or replace function public.app_announcement_read(target uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (select private.has_active_account()) and not (select private.is_client_account()) then
    raise exception 'You cannot open this.' using errcode = '42501';
  end if;
  insert into public.app_announcement_reads (announcement_id, profile_id)
  select a.id, (select auth.uid()) from public.app_announcements a
  where (target is null or a.id = target)
    and (a.created_by = (select auth.uid())
      or (select auth.uid()) = any (private.announcement_people(a)))
    and private.today() >= a.starts_on
  on conflict do nothing;
  update public.app_notifications n set read_at = now()
  where n.profile_id = (select auth.uid())
    and n.kind = 'announcement' and n.read_at is null
    and (target is null or n.href in ('/announcements#' || target, '/portal#' || target));
end;
$$;

revoke all on function
  private.announcement_people(public.app_announcements),
  private.shows_announcement(public.app_announcements),
  private.announcement_tell(public.app_announcements, uuid[]),
  public.app_announcements_today(),
  public.app_announcement_save(uuid, text, boolean, boolean, uuid[], date, date)
from public, anon, authenticated;
grant execute on function
  private.shows_announcement(public.app_announcements),
  public.app_announcements_today(),
  public.app_announcement_save(uuid, text, boolean, boolean, uuid[], date, date)
to authenticated;
