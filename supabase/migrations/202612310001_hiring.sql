-- Hiring: a campaign per open role, each with a public page on the website
-- where people send their CV. Applications only come in through the website's
-- own server (service role): nobody outside can read or write these tables, or
-- the CV files, directly.

create table public.app_hiring_campaigns (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique
    check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) between 3 and 90),
  title text not null check (length(btrim(title)) between 2 and 120),
  location text not null default '' check (length(location) <= 120),
  work_type text not null default '' check (length(work_type) <= 60),
  about text not null default '' check (length(about) <= 8000),
  is_open boolean not null default true,
  created_by uuid default auth.uid() references public.app_profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.app_hiring_applications (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.app_hiring_campaigns (id) on delete cascade,
  full_name text not null check (length(btrim(full_name)) between 2 and 120),
  email text not null check (length(email) between 5 and 254),
  phone text not null default '' check (length(phone) <= 40),
  city text not null default '' check (length(city) <= 80),
  link text not null default '' check (length(link) <= 300),
  note text not null default '' check (length(note) <= 3000),
  cv_path text not null unique check (length(cv_path) <= 200),
  cv_name text not null check (length(cv_name) <= 200),
  cv_size integer not null check (cv_size > 0 and cv_size <= 4194304),
  cv_type text not null check (cv_type in ('pdf', 'doc', 'docx')),
  status text not null default 'new'
    check (status in ('new', 'shortlisted', 'interview', 'rejected', 'hired')),
  ip_hash text not null default '' check (length(ip_hash) <= 64),
  user_agent text not null default '' check (length(user_agent) <= 300),
  created_at timestamptz not null default now(),
  notified_at timestamptz
);

-- One application per person per role.
create unique index app_hiring_applications_one_each
  on public.app_hiring_applications (campaign_id, lower(email));
create index app_hiring_applications_campaign_idx
  on public.app_hiring_applications (campaign_id, created_at desc);
create index app_hiring_applications_ip_idx
  on public.app_hiring_applications (ip_hash, created_at desc);
create index app_hiring_applications_notified_idx
  on public.app_hiring_applications (notified_at)
  where notified_at is not null;

-- Who hears about a new application (bell, phone and email). To start with,
-- only Ghulam's owner account (the Super Admin).
create table private.hiring_watchers (
  profile_id uuid primary key references public.app_profiles (id) on delete cascade,
  added_at timestamptz not null default now()
);
insert into private.hiring_watchers (profile_id)
select id from public.app_profiles
where id = '55bc86b6-6a7e-4a42-9b33-e7bd7e37f8e4'
on conflict do nothing;

create function private.app_hiring_touch()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger app_hiring_campaigns_touch
  before update on public.app_hiring_campaigns
  for each row execute function private.app_hiring_touch();

alter table public.app_hiring_campaigns enable row level security;
alter table public.app_hiring_applications enable row level security;

create policy "Hiring tab reads campaigns" on public.app_hiring_campaigns
  for select to authenticated using ((select private.can_see('hiring')));
create policy "Hiring tab adds campaigns" on public.app_hiring_campaigns
  for insert to authenticated with check ((select private.can_change('hiring')));
create policy "Hiring tab changes campaigns" on public.app_hiring_campaigns
  for update to authenticated
  using ((select private.can_change('hiring')))
  with check ((select private.can_change('hiring')));
create policy "Hiring tab deletes campaigns" on public.app_hiring_campaigns
  for delete to authenticated using ((select private.can_change('hiring')));

create policy "Hiring tab reads applications" on public.app_hiring_applications
  for select to authenticated using ((select private.can_see('hiring')));
create policy "Hiring tab changes applications" on public.app_hiring_applications
  for update to authenticated
  using ((select private.can_change('hiring')))
  with check ((select private.can_change('hiring')));
create policy "Hiring tab deletes applications" on public.app_hiring_applications
  for delete to authenticated using ((select private.can_change('hiring')));

-- The team only edits the parts of a campaign a person can see, and only the
-- status of an application. Applications are added by the server alone.
revoke all on public.app_hiring_campaigns, public.app_hiring_applications
  from public, anon, authenticated;
grant select, delete on public.app_hiring_campaigns to authenticated;
grant insert (slug, title, location, work_type, about, is_open)
  on public.app_hiring_campaigns to authenticated;
grant update (title, location, work_type, about, is_open)
  on public.app_hiring_campaigns to authenticated;
grant select, delete on public.app_hiring_applications to authenticated;
grant update (status) on public.app_hiring_applications to authenticated;

-- The open roles, for the public careers page.
create function public.app_hiring_open_roles()
returns table (slug text, title text, location text, work_type text, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select c.slug, c.title, c.location, c.work_type, c.created_at
  from public.app_hiring_campaigns c
  where c.is_open
  order by c.created_at desc
  limit 100;
$$;

-- One role's public page.
create function public.app_hiring_role(wanted text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', c.id,
    'slug', c.slug,
    'title', c.title,
    'location', c.location,
    'work_type', c.work_type,
    'about', c.about,
    'is_open', c.is_open
  )
  from public.app_hiring_campaigns c
  where c.slug = lower(left(wanted, 90));
$$;

-- Why an application would be refused, or 'ok'. Checked before the CV is
-- stored, and again inside app_hiring_apply.
create function public.app_hiring_check(campaign uuid, ip text, applicant text)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.app_hiring_campaigns where id = campaign) then
    return 'missing';
  end if;
  if not exists (
    select 1 from public.app_hiring_campaigns where id = campaign and is_open
  ) then
    return 'closed';
  end if;
  if exists (
    select 1 from public.app_hiring_applications
    where campaign_id = campaign and lower(email) = lower(btrim(applicant))
  ) then
    return 'duplicate';
  end if;
  -- Limits per network, generous because offices and phone networks share
  -- one address, and a cap per role so a flood cannot bury the real ones.
  if (
    select count(*) from public.app_hiring_applications
    where ip_hash = ip and created_at > now() - interval '1 hour'
  ) >= 6
  or (
    select count(*) from public.app_hiring_applications
    where ip_hash = ip and created_at > now() - interval '1 day'
  ) >= 30
  or (
    select count(*) from public.app_hiring_applications
    where campaign_id = campaign and created_at > now() - interval '1 hour'
  ) >= 200 then
    return 'busy';
  end if;
  return 'ok';
end;
$$;

-- Files one application, tells the watchers in the bell, and gives back the
-- addresses to email (none when more than 40 emails went out in the last hour).
create function public.app_hiring_apply(payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  campaign uuid := (payload ->> 'campaign_id')::uuid;
  ip text := coalesce(payload ->> 'ip_hash', '');
  verdict text;
  role_title text;
  application uuid;
  emails text[];
begin
  -- One at a time per network, so the limits cannot be raced.
  perform pg_advisory_xact_lock(hashtext('hiring:' || ip));

  verdict := public.app_hiring_check(campaign, ip, payload ->> 'email');
  if verdict <> 'ok' then
    raise exception 'hiring_%', verdict using errcode = 'P0001';
  end if;

  select title into role_title from public.app_hiring_campaigns where id = campaign;

  insert into public.app_hiring_applications (
    campaign_id, full_name, email, phone, city, link, note,
    cv_path, cv_name, cv_size, cv_type, ip_hash, user_agent
  ) values (
    campaign,
    btrim(payload ->> 'full_name'),
    lower(btrim(payload ->> 'email')),
    coalesce(btrim(payload ->> 'phone'), ''),
    coalesce(btrim(payload ->> 'city'), ''),
    coalesce(btrim(payload ->> 'link'), ''),
    coalesce(payload ->> 'note', ''),
    payload ->> 'cv_path',
    payload ->> 'cv_name',
    (payload ->> 'cv_size')::integer,
    payload ->> 'cv_type',
    ip,
    left(coalesce(payload ->> 'user_agent', ''), 300)
  )
  returning id into application;

  insert into public.app_notifications (profile_id, kind, title, body, href)
  select w.profile_id,
    'hiring_application',
    'New application: ' || btrim(payload ->> 'full_name'),
    role_title,
    '/hiring/' || campaign
  from private.hiring_watchers w
  join public.app_profiles p on p.id = w.profile_id
  where p.is_active and p.archived_at is null;

  if (
    select count(*) from public.app_hiring_applications
    where notified_at > now() - interval '1 hour'
  ) < 40 then
    select coalesce(array_agg(u.email::text), '{}') into emails
    from private.hiring_watchers w
    join public.app_profiles p on p.id = w.profile_id
    join auth.users u on u.id = w.profile_id
    where p.is_active and p.archived_at is null and u.email is not null;
  else
    emails := '{}';
  end if;

  return jsonb_build_object(
    'id', application,
    'campaign_id', campaign,
    'title', role_title,
    'emails', to_jsonb(emails)
  );
end;
$$;

create function public.app_hiring_notified(application uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.app_hiring_applications set notified_at = now() where id = application;
$$;

revoke all on function
  private.app_hiring_touch(),
  public.app_hiring_open_roles(),
  public.app_hiring_role(text),
  public.app_hiring_check(uuid, text, text),
  public.app_hiring_apply(jsonb),
  public.app_hiring_notified(uuid)
from public, anon, authenticated;
grant execute on function
  public.app_hiring_open_roles(),
  public.app_hiring_role(text),
  public.app_hiring_check(uuid, text, text),
  public.app_hiring_apply(jsonb),
  public.app_hiring_notified(uuid)
to service_role;

alter table public.app_notifications drop constraint app_notifications_kind_known;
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
      'team_chat',
      'channel_chat',
      'channel_people',
      'announcement',
      'contract',
      'client_meeting',
      'client_file',
      'client_payment',
      'performance',
      'hiring_application'
    )
  );

-- CVs: private, PDF or Word, up to 4 MB. No storage policies, so only the
-- server can put a file in or hand out a short-lived link to one.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'hiring-cvs',
  'hiring-cvs',
  false,
  4194304,
  array[
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ]
)
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Hiring is an owner tab, like Employees: the guard takes it off anyone else.
-- (Same function as live, with 'hiring' added to the owner-only list.)
create or replace function private.app_profile_tabs()
 returns trigger
 language plpgsql
 set search_path to ''
as $function$
declare
  other_tabs jsonb;
  sales_tabs jsonb;
begin
  select coalesce(jsonb_object_agg(t.key, t.value) filter (where t.key not like 'sales\_%'), '{}'),
         coalesce(jsonb_object_agg(t.key, t.value) filter (where t.key like 'sales\_%'), '{}')
  into other_tabs, sales_tabs
  from jsonb_each(new.tab_access) t
  where t.value in ('"read"', '"write"');

  if tg_op = 'UPDATE' and new.tab_access is not distinct from old.tab_access
    and new.sales_access is distinct from old.sales_access
  then
    -- Turned on or off from the Sales settings page.
    sales_tabs := case when new.sales_access then '{
      "sales_today": "write",
      "sales_warm": "write",
      "sales_campaigns": "write",
      "sales_pipeline": "write",
      "sales_meetings": "write",
      "sales_calendar": "write",
      "sales_jobs": "write"
    }'::jsonb else '{}'::jsonb end;
  end if;

  if new.role <> 'owner' then
    other_tabs := other_tabs - array['confidential', 'employees', 'performance', 'hiring'];
  end if;
  new.tab_access := other_tabs || sales_tabs;
  new.sales_access := sales_tabs <> '{}'::jsonb;
  if not new.sales_access then
    new.sales_setup := false;
    new.sales_review := false;
  end if;
  return new;
end;
$function$;
