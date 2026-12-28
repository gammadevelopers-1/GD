-- Notes on the dashboard. Only the person who wrote a note can read it, not even a Super Admin.

create table public.app_private_notes (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null default auth.uid() references public.app_profiles (id) on delete cascade,
  body text not null check (length(body) <= 20000 and btrim(body) <> ''),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index app_private_notes_mine_idx on public.app_private_notes (profile_id, updated_at desc);

create trigger app_private_notes_updated_at
  before update on public.app_private_notes
  for each row execute function private.set_updated_at();

alter table public.app_private_notes enable row level security;
revoke all on public.app_private_notes from public, anon, authenticated;
grant select, delete on public.app_private_notes to authenticated;
grant insert (id, body), update (id, body) on public.app_private_notes to authenticated;

create policy "own notes" on public.app_private_notes
  for all to authenticated
  using (profile_id = (select auth.uid()) and (select private.has_active_account()))
  with check (profile_id = (select auth.uid()) and (select private.has_active_account()));
