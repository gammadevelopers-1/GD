-- A campaign can ask applicants one question of its own (a cold message, a
-- piece of work made with AI). It shows on the role's form, and when it is
-- set an answer is required. The answer is kept in the application's note.

alter table public.app_hiring_campaigns
  add column question text not null default '' check (length(question) <= 500);

grant insert (question), update (question)
  on public.app_hiring_campaigns to authenticated;

create or replace function public.app_hiring_role(wanted text)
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
    'question', c.question,
    'is_open', c.is_open
  )
  from public.app_hiring_campaigns c
  where c.slug = lower(left(wanted, 90));
$$;

create or replace function public.app_hiring_apply(payload jsonb)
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
  role_question text;
  application uuid;
  emails text[];
begin
  -- One at a time per network, so the limits cannot be raced.
  perform pg_advisory_xact_lock(hashtext('hiring:' || ip));

  verdict := public.app_hiring_check(campaign, ip, payload ->> 'email');
  if verdict <> 'ok' then
    raise exception 'hiring_%', verdict using errcode = 'P0001';
  end if;

  select title, question into role_title, role_question
  from public.app_hiring_campaigns where id = campaign;

  if role_question <> '' and length(btrim(coalesce(payload ->> 'note', ''))) < 10 then
    raise exception 'hiring_answer' using errcode = 'P0001';
  end if;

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
    'question', role_question,
    'emails', to_jsonb(emails)
  );
end;
$$;

revoke all on function public.app_hiring_role(text), public.app_hiring_apply(jsonb)
  from public, anon, authenticated;
grant execute on function public.app_hiring_role(text), public.app_hiring_apply(jsonb)
  to service_role;
