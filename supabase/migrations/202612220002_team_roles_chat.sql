-- Team roles, one chat for everyone, and forgot password (22 Dec 2026).

-- Roles --------------------------------------------------------------------------
-- role stays the security level (owner is the Super Admin). member_type says
-- what kind of member someone is. Sales also opens the Sales pages.

alter table public.app_profiles
  add column member_type text not null default 'user'
  check (member_type in ('user', 'developer', 'sales'));

update public.app_profiles
set member_type = case when sales_access then 'sales' else 'developer' end
where role = 'member'
  and (sales_access or coalesce(job_title, '') ~* '(developer|engineer)');

create or replace function private.app_member_type_access()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.member_type = 'sales' then
    if tg_op = 'INSERT' or old.member_type <> 'sales' then
      new.sales_access := true;
    end if;
  elsif tg_op = 'UPDATE' and old.member_type = 'sales' then
    new.sales_access := false;
    new.sales_setup := false;
    new.sales_review := false;
  end if;
  return new;
end;
$$;

create trigger app_profiles_member_type
  before insert or update of member_type on public.app_profiles
  for each row execute function private.app_member_type_access();

revoke all on function private.app_member_type_access() from public, anon, authenticated;

-- Team chat ----------------------------------------------------------------------

create table public.app_team_messages (
  id uuid primary key default gen_random_uuid(),
  author_id uuid default auth.uid() references public.app_profiles (id) on delete set null,
  author_name text not null default '',
  body text not null check (length(btrim(body)) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index app_team_messages_created_idx on public.app_team_messages (created_at);
create index app_team_messages_author_idx on public.app_team_messages (author_id);

alter table public.app_team_messages enable row level security;
revoke all on public.app_team_messages from public, anon, authenticated;
grant select, insert on public.app_team_messages to authenticated;

create policy "team reads the team chat" on public.app_team_messages
  for select to authenticated
  using ((select private.current_app_role()) is not null);
create policy "team writes in the team chat" on public.app_team_messages
  for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and (select private.current_app_role()) is not null
  );

create trigger app_team_messages_stamp
  before insert on public.app_team_messages
  for each row execute function private.app_work_message_stamp();

alter table public.app_notifications
  drop constraint if exists app_notifications_kind_known;

alter table public.app_notifications
  add constraint app_notifications_kind_known check (
    kind in (
      'env_access',
      'project_member',
      'project_lead',
      'week_planned',
      'task_assigned',
      'session_revoked',
      'sales_meeting',
      'sales_meeting_soon',
      'sales_notes_due',
      'sales_step',
      'sales_follow_up',
      'task_chat',
      'task_people',
      'team_chat'
    )
  );

create or replace function private.app_team_message_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  recipients uuid[];
begin
  select array_agg(p.id) into recipients
  from public.app_profiles p
  where p.is_active and p.archived_at is null;

  perform private.deliver_notification(
    recipients,
    'team_chat',
    'Team chat',
    left(coalesce(nullif(new.author_name, ''), 'Someone') || ': ' || new.body, 600),
    '/chat'
  );
  return null;
end;
$$;

create trigger app_team_messages_notify
  after insert on public.app_team_messages
  for each row execute function private.app_team_message_notify();

revoke all on function private.app_team_message_notify() from public, anon, authenticated;

-- Names only, so members can see who is in the chat.
create or replace function public.app_team_chat_people()
returns table (id uuid, name text)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, coalesce(nullif(btrim(p.display_name), ''), p.full_name)
  from public.app_profiles p
  where (select private.current_app_role()) is not null
    and p.is_active and p.archived_at is null
  order by 2
$$;

revoke all on function public.app_team_chat_people() from public, anon;
grant execute on function public.app_team_chat_people() to authenticated;

-- Forgot password ----------------------------------------------------------------
-- Server only. Answers with the account to email, or null when there is none
-- or someone is asking too often.

create table public.app_password_resets (
  id bigint generated always as identity primary key,
  email_key text not null,
  ip_key text not null,
  asked_at timestamptz not null default now()
);
create index app_password_resets_email_idx on public.app_password_resets (email_key, asked_at);
create index app_password_resets_ip_idx on public.app_password_resets (ip_key, asked_at);

alter table public.app_password_resets enable row level security;
revoke all on public.app_password_resets from public, anon, authenticated;

create or replace function public.app_password_reset_ask(address text, ip text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  wanted text := lower(btrim(coalesce(address, '')));
  account record;
begin
  delete from public.app_password_resets r where r.asked_at < now() - interval '1 day';

  if (select count(*) from public.app_password_resets r
      where r.ip_key = ip and r.asked_at > now() - interval '1 hour') >= 20
    or (select count(*) from public.app_password_resets r
      where r.email_key = wanted and r.asked_at > now() - interval '1 hour') >= 5
    or exists (select 1 from public.app_password_resets r
      where r.email_key = wanted and r.asked_at > now() - interval '1 minute')
  then
    return null;
  end if;

  insert into public.app_password_resets (email_key, ip_key) values (wanted, ip);

  select p.id, u.email, p.full_name into account
  from auth.users u
  join public.app_profiles p on p.id = u.id
  where lower(u.email) = wanted and p.is_active and p.archived_at is null;

  if account.id is null then
    return null;
  end if;

  update public.app_profiles p set password_link_pending = true where p.id = account.id;

  return jsonb_build_object(
    'id', account.id, 'email', account.email, 'name', account.full_name
  );
end;
$$;

revoke all on function public.app_password_reset_ask(text, text) from public, anon, authenticated;
grant execute on function public.app_password_reset_ask(text, text) to service_role;
