-- A second logo for dark mode (Ghulam, 24 Dec). A project with only one logo
-- shows it in both themes; with a dark one too, dark mode shows that instead.
-- Same bucket and file shape as logo_path (202612240002).

alter table public.app_work_projects
  add column if not exists logo_dark_path text;

alter table public.app_work_projects
  drop constraint if exists app_work_projects_logo_dark_path_shape;
alter table public.app_work_projects
  add constraint app_work_projects_logo_dark_path_shape
  check (
    logo_dark_path is null
    or logo_dark_path ~ '^project/[0-9a-f-]{36}/[0-9a-f-]{36}\.(png|jpe?g|webp|gif|avif)$'
  );
