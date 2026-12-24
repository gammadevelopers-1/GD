-- A logo for each project in Tasks (Ghulam, 24 Dec): shown at the start of
-- the project's row, beside its name on the project page and on its tasks.
--
-- Logos live in the public bucket app-work-logos, at
--   project/<project id>/<random id>.<png|jpg|webp|gif|avif>
-- The screen shrinks a logo to 256 px before it uploads, so files stay small.
-- Anyone who can change projects can upload one; the server removes the old
-- file when a logo is changed or the project is deleted.

alter table public.app_work_projects
  add column if not exists logo_path text;

alter table public.app_work_projects
  drop constraint if exists app_work_projects_logo_path_shape;
alter table public.app_work_projects
  add constraint app_work_projects_logo_path_shape
  check (
    logo_path is null
    or logo_path ~ '^project/[0-9a-f-]{36}/[0-9a-f-]{36}\.(png|jpe?g|webp|gif|avif)$'
  );

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'app-work-logos', 'app-work-logos', true, 2 * 1024 * 1024,
  array['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists work_logos_insert on storage.objects;
create policy work_logos_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'app-work-logos'
    and (select private.can_change('projects'))
    and (string_to_array(name, '/'))[1] = 'project'
  );
