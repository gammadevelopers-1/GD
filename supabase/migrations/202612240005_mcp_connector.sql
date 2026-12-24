-- The GD connector for Claude (MCP), with its own small OAuth sign-in.
--
-- Claude (web, desktop, phone, Claude Code) connects to /api/mcp. The person
-- signs in to GD once and allows it; Claude then gets a token that acts as
-- that person, through the same rules as the screens.
--
-- Everything here lives in the private schema and is only reached through
-- the functions below, which only the server (service_role) may call.
-- Tokens and codes are stored as SHA-256 hashes, never as they are.
-- Who may connect: the people in private.mcp_access (only Ghulam for now).

create table if not exists private.mcp_access (
  profile_id uuid primary key references public.app_profiles(id) on delete cascade,
  added_at timestamptz not null default now()
);

-- An app that connects: registered by itself (DCR), or known by the address
-- of its own details page (client id metadata document), like Claude's.
create table if not exists private.mcp_clients (
  id text primary key,
  name text not null default '',
  redirect_uris text[] not null,
  kind text not null check (kind in ('registered', 'metadata')),
  created_at timestamptz not null default now(),
  constraint mcp_clients_id_size check (char_length(id) between 8 and 500),
  constraint mcp_clients_name_size check (char_length(name) <= 200),
  constraint mcp_clients_redirects check (
    cardinality(redirect_uris) between 1 and 10
  )
);

-- A sign-in code, good once, for ten minutes.
create table if not exists private.mcp_codes (
  code_hash text primary key,
  client_id text not null references private.mcp_clients(id) on delete cascade,
  profile_id uuid not null references public.app_profiles(id) on delete cascade,
  redirect_uri text not null,
  code_challenge text not null,
  resource text,
  scope text,
  expires_at timestamptz not null,
  used_at timestamptz
);

-- One row per connection. The refresh token turns into a new pair each time.
-- session_box: the Supabase session the connection acts with, encrypted by
-- the server.
create table if not exists private.mcp_tokens (
  id uuid primary key default gen_random_uuid(),
  client_id text not null references private.mcp_clients(id) on delete cascade,
  profile_id uuid not null references public.app_profiles(id) on delete cascade,
  access_hash text not null unique,
  refresh_hash text not null unique,
  access_expires_at timestamptz not null,
  refresh_expires_at timestamptz not null,
  resource text,
  scope text,
  session_box text,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);

create index if not exists mcp_tokens_profile on private.mcp_tokens (profile_id);
create index if not exists mcp_codes_expires on private.mcp_codes (expires_at);

revoke all on private.mcp_access, private.mcp_clients, private.mcp_codes, private.mcp_tokens
  from public, anon, authenticated;

-- Ghulam's owner account (the Super Admin).
insert into private.mcp_access (profile_id)
select id from public.app_profiles where id = '55bc86b6-6a7e-4a42-9b33-e7bd7e37f8e4'
on conflict do nothing;

create or replace function private.mcp_allowed(person uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from private.mcp_access a
    join public.app_profiles p on p.id = a.profile_id
    where a.profile_id = person
      and p.is_active
      and p.archived_at is null
  );
$$;

create or replace function public.app_mcp_may_connect(person uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.mcp_allowed(person);
$$;

create or replace function public.app_mcp_client_save(
  client text,
  client_name text,
  redirects text[],
  client_kind text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if client_kind = 'registered' then
    -- Anyone may register; keep a stranger from filling the table.
    if (select count(*) from private.mcp_clients
        where kind = 'registered' and created_at > now() - interval '1 hour') >= 200 then
      raise exception 'Too many apps registered just now. Try again later.';
    end if;
    insert into private.mcp_clients (id, name, redirect_uris, kind)
    values (client, left(coalesce(client_name, ''), 200), redirects, 'registered');
  else
    insert into private.mcp_clients (id, name, redirect_uris, kind)
    values (client, left(coalesce(client_name, ''), 200), redirects, 'metadata')
    on conflict (id) do update
      set name = excluded.name, redirect_uris = excluded.redirect_uris
      where private.mcp_clients.kind = 'metadata';
  end if;
end;
$$;

create or replace function public.app_mcp_client(client text)
returns table (id text, name text, redirect_uris text[], kind text)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.name, c.redirect_uris, c.kind
  from private.mcp_clients c
  where c.id = client;
$$;

create or replace function public.app_mcp_code_create(
  code text,
  client text,
  person uuid,
  redirect text,
  challenge text,
  wanted_resource text,
  wanted_scope text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.mcp_allowed(person) then
    raise exception 'This account may not connect apps yet.';
  end if;
  -- Apps on the person's own computer (Claude Code) come back on a port that
  -- changes every time, so for those the port is not compared (RFC 8252).
  if not exists (
    select 1 from private.mcp_clients c
    where c.id = client
      and (
        redirect = any (c.redirect_uris)
        or (
          redirect ~ '^http://(localhost|127\.0\.0\.1|\[::1\])(:[0-9]+)?/'
          and regexp_replace(redirect, '^(http://(localhost|127\.0\.0\.1|\[::1\]))(:[0-9]+)?', '\1') in (
            select regexp_replace(u, '^(http://(localhost|127\.0\.0\.1|\[::1\]))(:[0-9]+)?', '\1')
            from unnest(c.redirect_uris) u
          )
        )
      )
  ) then
    raise exception 'That app is not known.';
  end if;
  delete from private.mcp_codes where expires_at < now() - interval '1 day';
  insert into private.mcp_codes (
    code_hash, client_id, profile_id, redirect_uri, code_challenge,
    resource, scope, expires_at
  ) values (
    code, client, person, redirect, challenge,
    wanted_resource, wanted_scope, now() + interval '10 minutes'
  );
end;
$$;

-- Uses a code up. Returns nothing if it is wrong, spent or too old.
create or replace function public.app_mcp_code_take(
  code text,
  client text,
  redirect text
)
returns table (profile_id uuid, code_challenge text, resource text, scope text)
language plpgsql
security definer
set search_path = ''
as $$
begin
  return query
  with taken as (
    update private.mcp_codes c
       set used_at = now()
     where c.code_hash = code
       and c.client_id = client
       and c.redirect_uri = redirect
       and c.used_at is null
       and c.expires_at > now()
       and private.mcp_allowed(c.profile_id)
    returning c.profile_id, c.code_challenge, c.resource, c.scope
  )
  select * from taken;
end;
$$;

create or replace function public.app_mcp_token_create(
  person uuid,
  client text,
  access text,
  refresh text,
  access_seconds integer,
  refresh_seconds integer,
  wanted_resource text,
  wanted_scope text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  made uuid;
begin
  if not private.mcp_allowed(person) then
    raise exception 'This account may not connect apps yet.';
  end if;
  insert into private.mcp_tokens (
    client_id, profile_id, access_hash, refresh_hash,
    access_expires_at, refresh_expires_at, resource, scope
  ) values (
    client, person, access, refresh,
    now() + make_interval(secs => access_seconds),
    now() + make_interval(secs => refresh_seconds),
    wanted_resource, wanted_scope
  )
  returning id into made;
  return made;
end;
$$;

-- Swaps a refresh token for a new pair. The old refresh token stops working.
create or replace function public.app_mcp_token_refresh(
  old_refresh text,
  client text,
  access text,
  refresh text,
  access_seconds integer,
  refresh_seconds integer
)
returns table (id uuid, scope text)
language plpgsql
security definer
set search_path = ''
as $$
begin
  return query
  with swapped as (
    update private.mcp_tokens t
       set access_hash = access,
           refresh_hash = refresh,
           access_expires_at = now() + make_interval(secs => access_seconds),
           refresh_expires_at = now() + make_interval(secs => refresh_seconds),
           last_used_at = now()
     where t.refresh_hash = old_refresh
       and t.client_id = client
       and t.revoked_at is null
       and t.refresh_expires_at > now()
       and private.mcp_allowed(t.profile_id)
    returning t.id, t.scope
  )
  select * from swapped;
end;
$$;

-- Who a token acts as, while it is good and the person may still connect.
create or replace function public.app_mcp_token_check(access text)
returns table (id uuid, profile_id uuid, email text, session_box text)
language plpgsql
security definer
set search_path = ''
as $$
begin
  update private.mcp_tokens t
     set last_used_at = now()
   where t.access_hash = access
     and (t.last_used_at is null or t.last_used_at < now() - interval '1 minute');

  return query
  select t.id, t.profile_id, u.email::text, t.session_box
  from private.mcp_tokens t
  join auth.users u on u.id = t.profile_id
  where t.access_hash = access
    and t.revoked_at is null
    and t.access_expires_at > now()
    and private.mcp_allowed(t.profile_id);
end;
$$;

create or replace function public.app_mcp_token_keep_session(token uuid, box text)
returns void
language sql
security definer
set search_path = ''
as $$
  update private.mcp_tokens set session_box = box where id = token;
$$;

revoke all on function
  private.mcp_allowed(uuid),
  public.app_mcp_may_connect(uuid),
  public.app_mcp_client_save(text, text, text[], text),
  public.app_mcp_client(text),
  public.app_mcp_code_create(text, text, uuid, text, text, text, text),
  public.app_mcp_code_take(text, text, text),
  public.app_mcp_token_create(uuid, text, text, text, integer, integer, text, text),
  public.app_mcp_token_refresh(text, text, text, text, integer, integer),
  public.app_mcp_token_check(text),
  public.app_mcp_token_keep_session(uuid, text)
from public, anon, authenticated;

grant execute on function
  public.app_mcp_may_connect(uuid),
  public.app_mcp_client_save(text, text, text[], text),
  public.app_mcp_client(text),
  public.app_mcp_code_create(text, text, uuid, text, text, text, text),
  public.app_mcp_code_take(text, text, text),
  public.app_mcp_token_create(uuid, text, text, text, integer, integer, text, text),
  public.app_mcp_token_refresh(text, text, text, text, integer, integer),
  public.app_mcp_token_check(text),
  public.app_mcp_token_keep_session(uuid, text)
to service_role;
