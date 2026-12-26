-- One message from the Super Admin to the whole team.

create table public.app_announcements (
  id uuid primary key default gen_random_uuid(),
  body text not null check (length(btrim(body)) between 1 and 2000),
  created_by uuid default auth.uid() references public.app_profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index app_announcements_new_idx on public.app_announcements (created_at desc);

create table public.app_announcement_reads (
  announcement_id uuid not null references public.app_announcements (id) on delete cascade,
  profile_id uuid not null references public.app_profiles (id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (announcement_id, profile_id)
);

alter table public.app_announcements enable row level security;
alter table public.app_announcement_reads enable row level security;
revoke all on public.app_announcements, public.app_announcement_reads from public, anon, authenticated;
grant select, delete on public.app_announcements to authenticated;
grant insert (body) on public.app_announcements to authenticated;
grant select on public.app_announcement_reads to authenticated;

create policy "team reads announcements" on public.app_announcements
  for select to authenticated using ((select private.has_active_account()));
create policy "owner adds announcements" on public.app_announcements
  for insert to authenticated with check ((select private.is_owner()));
create policy "owner deletes announcements" on public.app_announcements
  for delete to authenticated using ((select private.is_owner()));
create policy "own reads, or all for the owner" on public.app_announcement_reads
  for select to authenticated
  using (profile_id = (select auth.uid()) or (select private.is_owner()));

-- Tells everyone, and counts it as read for the person who wrote it.
create function private.app_announcement_added()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.app_announcement_reads (announcement_id, profile_id)
  select new.id, p.id from public.app_profiles p where p.id = new.created_by;
  perform private.deliver_notification(
    array(select p.id from public.app_profiles p),
    'announcement', 'Announcement', left(new.body, 600), '/announcements#' || new.id
  );
  return null;
end;
$$;
create trigger app_announcement_added
  after insert on public.app_announcements
  for each row execute function private.app_announcement_added();

create function private.app_announcement_gone()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.app_notifications n
  where n.kind = 'announcement' and n.href = '/announcements#' || old.id;
  return null;
end;
$$;
create trigger app_announcement_gone
  after delete on public.app_announcements
  for each row execute function private.app_announcement_gone();

-- What this person has not read yet, newest first. Someone new does not get the old ones.
create function public.app_announcements_new()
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
    and a.created_at > greatest(me.created_at, now() - interval '30 days')
    and not exists (
      select 1 from public.app_announcement_reads r
      where r.announcement_id = a.id and r.profile_id = me.id
    )
  order by a.created_at desc
$$;

-- Null reads them all.
create function public.app_announcement_read(target uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (select private.has_active_account()) then
    raise exception 'You cannot open this.' using errcode = '42501';
  end if;
  insert into public.app_announcement_reads (announcement_id, profile_id)
  select a.id, (select auth.uid()) from public.app_announcements a
  where target is null or a.id = target
  on conflict do nothing;
  update public.app_notifications n set read_at = now()
  where n.profile_id = (select auth.uid())
    and n.kind = 'announcement' and n.read_at is null
    and (target is null or n.href = '/announcements#' || target);
end;
$$;

revoke all on function
  private.app_announcement_added(),
  private.app_announcement_gone(),
  public.app_announcements_new(),
  public.app_announcement_read(uuid)
from public, anon;
grant execute on function
  public.app_announcements_new(),
  public.app_announcement_read(uuid)
to authenticated;
