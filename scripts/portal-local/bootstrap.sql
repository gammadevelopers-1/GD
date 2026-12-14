-- The parts of Supabase the migrations expect. Local only.

create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;

create schema extensions;
create extension pgcrypto schema extensions;
grant usage on schema extensions to anon, authenticated, service_role;
alter database postgres set search_path = "$user", public, extensions;
set search_path = "$user", public, extensions;

grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;

create schema auth;
grant usage on schema auth to anon, authenticated, service_role;

create table auth.users (
  id uuid primary key default gen_random_uuid(),
  email text unique not null,
  encrypted_password text,
  raw_app_meta_data jsonb not null default '{"provider":"email"}',
  raw_user_meta_data jsonb not null default '{}',
  email_confirmed_at timestamptz default now(),
  last_sign_in_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table auth.sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  refreshed_at timestamp,
  not_after timestamptz,
  user_agent text,
  ip inet
);

create function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
$$;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(auth.jwt() ->> 'sub', '')::uuid
$$;
create function auth.role() returns text language sql stable as $$
  select auth.jwt() ->> 'role'
$$;

create schema storage;
grant usage on schema storage to anon, authenticated, service_role;

create table storage.buckets (
  id text primary key,
  name text not null,
  public boolean not null default false,
  file_size_limit bigint,
  allowed_mime_types text[]
);

create table storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text references storage.buckets(id),
  name text not null,
  owner uuid,
  metadata jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (bucket_id, name)
);
alter table storage.objects enable row level security;
grant all on storage.objects, storage.buckets to anon, authenticated, service_role;

create function storage.foldername(name text) returns text[] language sql immutable as $$
  select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1]
$$;

-- What scripts/portal-dev.mjs calls to sign people in and keep files.
create schema dev;
grant usage on schema dev to anon, authenticated, service_role;

create table dev.applied (name text primary key);

create function dev.sign_in(address text, secret text) returns jsonb
language sql security definer set search_path = '' as $$
  select to_jsonb(u) - 'encrypted_password' from auth.users u
  where u.email = lower(address)
    and u.encrypted_password = extensions.crypt(secret, u.encrypted_password)
$$;

create function dev.open_session(target uuid, agent text) returns uuid
language sql security definer set search_path = '' as $$
  insert into auth.sessions (user_id, user_agent, ip) values (target, agent, '127.0.0.1') returning id
$$;

create function dev.account(target uuid) returns jsonb
language sql security definer set search_path = '' as $$
  select to_jsonb(u) - 'encrypted_password' from auth.users u where u.id = target
$$;

create function dev.add_account(payload jsonb) returns jsonb
language sql security definer set search_path = '' as $$
  insert into auth.users (id, email, encrypted_password, raw_app_meta_data, raw_user_meta_data)
  values (
    coalesce((payload ->> 'id')::uuid, gen_random_uuid()), lower(payload ->> 'email'),
    extensions.crypt(payload ->> 'password', extensions.gen_salt('bf', 6)),
    '{"provider":"email"}'::jsonb || coalesce(payload -> 'app_metadata', '{}'),
    coalesce(payload -> 'user_metadata', '{}')
  )
  returning to_jsonb(users) - 'encrypted_password'
$$;

-- These run as the caller, so the storage rules are really checked.
create function dev.put_object(bucket text, path text) returns void
language sql as $$
  insert into storage.objects (bucket_id, name, owner) values (bucket, path, auth.uid())
$$;
create function dev.seen(bucket text, paths text[]) returns jsonb
language sql stable as $$
  select coalesce(jsonb_agg(o.name), '[]') from storage.objects o
  where o.bucket_id = bucket and o.name = any(paths)
$$;
create function dev.drop_objects(bucket text, paths text[]) returns jsonb
language sql as $$
  with gone as (delete from storage.objects o where o.bucket_id = bucket and o.name = any(paths) returning o.name)
  select coalesce(jsonb_agg(gone.name), '[]') from gone
$$;

revoke all on all functions in schema dev from public;
grant execute on all functions in schema dev to service_role;
grant execute on function dev.put_object(text, text), dev.seen(text, text[]), dev.drop_objects(text, text[]) to authenticated;
