-- Who is online, who is typing, photos and @mentions in chat (22 Dec 2026).

create table public.app_presence (
  profile_id uuid primary key references public.app_profiles (id) on delete cascade,
  seen_at timestamptz not null default now(),
  typing_room text,
  typing_at timestamptz
);
alter table public.app_presence enable row level security;
revoke all on public.app_presence from public, anon, authenticated;

-- Says "I am here", and gives back everyone when a room is open.
create or replace function public.app_chat_here(room text default null, typing boolean default false)
returns table (id uuid, name text, avatar_path text, seen_at timestamptz, online boolean, is_typing boolean)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  here text := app_chat_here.room;
begin
  if (select private.current_app_role()) is null then
    return;
  end if;
  if here is not null and here <> 'team' then
    if here !~ '^[0-9a-f-]{36}$' or not private.on_work_task(here::uuid) then
      here := null;
    end if;
  end if;

  insert into public.app_presence as p (profile_id, seen_at, typing_room, typing_at)
  values (
    auth.uid(), now(),
    case when typing then here end,
    case when typing and here is not null then now() end
  )
  on conflict (profile_id) do update
  set seen_at = now(),
      typing_room = case when here is null then p.typing_room else excluded.typing_room end,
      typing_at = case when here is null then p.typing_at else excluded.typing_at end;

  if here is null then
    return;
  end if;
  return query
  select p.id,
    coalesce(nullif(btrim(p.display_name), ''), p.full_name),
    p.avatar_path,
    s.seen_at,
    coalesce(s.seen_at > now() - interval '70 seconds', false),
    coalesce(s.typing_room = here and s.typing_at > now() - interval '7 seconds', false)
  from public.app_profiles p
  left join public.app_presence s on s.profile_id = p.id
  where p.is_active and p.archived_at is null
  order by 2;
end;
$$;
revoke all on function public.app_chat_here(text, boolean) from public, anon;
grant execute on function public.app_chat_here(text, boolean) to authenticated;

-- People named with @ in a message. Longest names first, so "@Ali Khan" is not "@Ali".
create or replace function private.chat_mentions(body text)
returns uuid[]
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  words text := lower(coalesce(body, ''));
  found uuid[] := '{}';
  person record;
begin
  if position('@' in words) = 0 then
    return found;
  end if;
  if words ~ '(^|[^[:alnum:]_.])@(everyone|team|all)($|[^[:alnum:]_])' then
    return array(select p.id from public.app_profiles p where p.is_active);
  end if;
  for person in
    select lower(coalesce(nullif(btrim(p.display_name), ''), p.full_name)) as name,
      array_agg(p.id) as ids
    from public.app_profiles p
    where p.is_active and p.archived_at is null
    group by 1
    order by length(lower(coalesce(nullif(btrim(p.display_name), ''), p.full_name))) desc
  loop
    if position('@' || person.name in words) > 0 then
      found := found || person.ids;
      words := replace(words, '@' || person.name, ' ');
    end if;
  end loop;
  return found;
end;
$$;
revoke all on function private.chat_mentions(text) from public, anon, authenticated;

create or replace function private.app_team_message_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  called uuid[] := private.chat_mentions(new.body);
  who text := coalesce(nullif(new.author_name, ''), 'Someone');
  words text := private.chat_preview(new.body, new.files);
  recipients uuid[];
begin
  select array_agg(p.id) into recipients
  from public.app_profiles p
  where p.is_active and p.archived_at is null;

  perform private.deliver_notification(
    array(select unnest(recipients) intersect select unnest(called)),
    'team_chat',
    'Team chat',
    left(who || ' mentioned you: ' || words, 600),
    '/chat'
  );
  perform private.deliver_notification(
    array(select unnest(recipients) except select unnest(called)),
    'team_chat',
    'Team chat',
    left(who || ': ' || words, 600),
    '/chat'
  );
  return null;
end;
$$;


create or replace function private.app_work_message_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  called uuid[] := private.chat_mentions(new.body);
  who text := coalesce(nullif(new.author_name, ''), 'Someone');
  words text := private.chat_preview(new.body, new.files);
  task_row record;
  recipients uuid[];
begin
  select t.number, t.title, t.person_id, t.manager_id
  into task_row
  from public.app_work_tasks t
  where t.id = new.task_id;

  select coalesce(array_agg(distinct p.profile_id), array[]::uuid[])
  into recipients
  from public.app_work_people p
  where p.profile_id is not null
    and (
      p.id = task_row.person_id
      or p.id = task_row.manager_id
      or exists (
        select 1 from public.app_work_task_people x
        where x.task_id = new.task_id and x.person_id = p.id
      )
    );

  perform private.deliver_notification(
    array(select unnest(recipients) intersect select unnest(called)),
    'task_chat',
    left('T-' || task_row.number || ' ' || task_row.title, 160),
    left(who || ' mentioned you: ' || words, 600),
    '/tasks/' || task_row.number
  );
  perform private.deliver_notification(
    array(select unnest(recipients) except select unnest(called)),
    'task_chat',
    left('T-' || task_row.number || ' ' || task_row.title, 160),
    left(who || ': ' || words, 600),
    '/tasks/' || task_row.number
  );
  return null;
end;
$$;

