-- What a client can do: read, approve, write in the chat and take back their own message.
-- Files they add stay, the team deletes them. They can have a picture of their own.

-- Tags on shared files. "Invoices" is always offered, the others exist while a file has them.
alter table public.app_client_files add column tags text[] not null default '{}';
grant insert (tags), update (tags) on public.app_client_files to authenticated;

create function private.app_client_file_tags()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- "invoices" is the same tag as "Invoices". The spelling the project already has wins.
  new.tags := array(
    select coalesce(
      case when lower(x.name) = 'invoices' then 'Invoices' end,
      (select o.tag
       from public.app_client_files f, unnest(f.tags) as o(tag)
       where f.project_id = new.project_id and f.id <> new.id and lower(o.tag) = lower(x.name)
       limit 1),
      x.name
    )
    from (
      select distinct on (lower(c.name)) c.name, c.place
      from (
        select btrim(regexp_replace(t.tag, '\s+', ' ', 'g')) as name, t.place
        from unnest(coalesce(new.tags, '{}')) with ordinality as t(tag, place)
      ) c
      where c.name <> ''
      order by lower(c.name), c.place
    ) x
    order by x.place
  );
  if cardinality(new.tags) > 10 then
    raise exception 'A file can have up to 10 tags.' using errcode = 'P0001';
  end if;
  if exists (select 1 from unnest(new.tags) as t(name) where length(t.name) > 40) then
    raise exception 'A tag can have up to 40 letters.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger app_client_file_tags
  before insert or update of tags on public.app_client_files
  for each row execute function private.app_client_file_tags();

create function private.changes_client_file(project uuid, adder uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not private.is_client_account() and (
    coalesce(private.runs_project(project), false)
    or (adder = (select auth.uid()) and coalesce(private.can_change('projects'), false))
  )
$$;

drop policy "whoever added a shared file names it" on public.app_client_files;
drop policy "whoever added a shared file deletes it" on public.app_client_files;
create policy "the team changes shared files" on public.app_client_files
  for update to authenticated
  using ((select private.changes_client_file(project_id, added_by)))
  with check ((select private.changes_client_file(project_id, added_by)));
create policy "the team deletes shared files" on public.app_client_files
  for delete to authenticated
  using ((select private.changes_client_file(project_id, added_by)));

-- A picture and a name of their own ---------------------------------------------------

alter table public.app_client_users add column avatar_path text;

alter policy "avatars_own_insert" on storage.objects
  with check (
    bucket_id = 'app-avatars'
    and ((select private.has_active_account()) or (select private.is_client_account()))
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create function public.app_client_profile_save(new_name text, new_avatar_path text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  account uuid := (select auth.uid());
  clean text := btrim(regexp_replace(coalesce(new_name, ''), '\s+', ' ', 'g'));
begin
  if not (select private.is_client_account()) then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  if length(clean) not between 1 and 120 then
    raise exception 'Write your name, up to 120 letters.' using errcode = 'P0001';
  end if;
  if new_avatar_path is not null and not starts_with(new_avatar_path, account || '/') then
    raise exception 'That file does not belong to this account.' using errcode = '42501';
  end if;
  update public.app_client_users u
  set full_name = clean, avatar_path = coalesce(new_avatar_path, u.avatar_path)
  where u.id = account;
end;
$$;

-- Their own picture, the other clients on the project, and the team they work with.
create or replace function private.client_sees_face(file text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select starts_with(file, (select auth.uid()) || '/') or exists (
    select 1
    from public.app_work_project_clients c
    where c.client_id = (select auth.uid()) and private.is_work_client(c.project_id) and (
      exists (
        select 1 from public.app_client_users u
        join public.app_work_project_clients x on x.client_id = u.id and x.project_id = c.project_id
        where u.avatar_path = client_sees_face.file
      )
      or exists (
        select 1 from public.app_profiles a
        join public.app_channels h on h.project_id = c.project_id
        where a.avatar_path = client_sees_face.file and a.id = any (private.channel_accounts(h.id))
      )
      or exists (
        select 1 from public.app_profiles a
        join public.app_work_people w on w.profile_id = a.id
        join public.app_work_tasks t on t.person_id = w.id and t.project_id = c.project_id
        where a.avatar_path = client_sees_face.file
      )
    )
  )
$$;

-- The pictures of these accounts, team and clients, that this person may see.
create function public.app_faces(accounts uuid[])
returns table (id uuid, avatar_path text)
language sql
stable
security definer
set search_path = ''
as $$
  select x.id, x.avatar_path
  from (
    select a.id, a.avatar_path from public.app_profiles a where a.id = any (accounts)
    union all
    select u.id, u.avatar_path from public.app_client_users u where u.id = any (accounts)
  ) x
  where x.avatar_path is not null
    and ((select private.has_active_account()) or private.client_sees_face(x.avatar_path))
$$;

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
begin
  perform pg_temp.swap('public.app_chat_here(text, boolean)',
    'u.email), null::text', 'u.email), u.avatar_path');
  perform pg_temp.swap('public.app_message_inbox()',
    'left join public.app_profiles p on p.id = w.author_id',
    'left join public.app_profiles p on p.id = w.author_id
    left join public.app_client_users k on k.id = w.author_id');
  perform pg_temp.swap('public.app_message_inbox()',
    '''avatar_path'', p.avatar_path', '''avatar_path'', coalesce(p.avatar_path, k.avatar_path)');
  -- A client takes a message back, they do not change it.
  perform pg_temp.swap('public.app_chat_edit(text, uuid, text)',
    'and private.writes_in_channel(m.channel_id)',
    'and private.writes_in_channel(m.channel_id) and not (select private.is_client_account())');
  -- The client's Tasks page shows the same columns as ours.
  perform pg_temp.swap('public.app_client_work(uuid)',
    'join one o on t.project_id = o.id',
    'join one o on t.project_id = o.id
      left join public.app_work_people w on w.id = t.person_id
      left join public.app_profiles a on a.id = w.profile_id');
  perform pg_temp.swap('public.app_client_work(uuid)',
    '''id'', t.id, ''title'', t.title, ''status'', t.status, ''date'', t.task_date',
    '''id'', t.id, ''title'', t.title, ''status'', t.status, ''date'', t.task_date,
        ''code'', private.work_code(t.project_id, t.project_number, t.number),
        ''priority'', t.priority, ''person'', w.name, ''photo'', a.avatar_path');
end;
$$;

revoke all on function
  private.app_client_file_tags(),
  private.changes_client_file(uuid, uuid),
  public.app_client_profile_save(text, text),
  public.app_faces(uuid[])
from public, anon, authenticated;
grant execute on function
  private.changes_client_file(uuid, uuid),
  public.app_client_profile_save(text, text),
  public.app_faces(uuid[])
to authenticated;

-- The size limit is set once for the whole project, in the Supabase storage settings.
update storage.buckets set file_size_limit = null
where id in ('app-chat-files', 'app-work-files', 'app-company-files', 'app-client-files');
