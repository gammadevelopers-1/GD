-- The careers form lets everyone in (Ghulam, 1 Jan 2027). The only guard
-- left is a spam limit, counted per try rather than per stored application,
-- so the same address cannot churn one row thousands of times either.
-- Applying again with the same email now replaces the older CV instead of
-- being refused.

create table if not exists private.hiring_tries (
  id bigint generated always as identity primary key,
  ip_hash text not null,
  campaign_id uuid not null,
  tried_at timestamptz not null default now()
);
create index if not exists hiring_tries_ip_idx
  on private.hiring_tries (ip_hash, tried_at desc);
create index if not exists hiring_tries_at_idx
  on private.hiring_tries (tried_at desc);
revoke all on private.hiring_tries from public, anon, authenticated;

create or replace function public.app_hiring_check(
  campaign uuid,
  ip text,
  applicant text
)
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
  -- Spam limits only. Generous per network, because offices and phone
  -- networks share one address; a ceiling for the whole site on top.
  if (
    select count(*) from private.hiring_tries
    where ip_hash = ip and tried_at > now() - interval '1 hour'
  ) >= 20
  or (
    select count(*) from private.hiring_tries
    where ip_hash = ip and tried_at > now() - interval '1 day'
  ) >= 100
  or (
    select count(*) from private.hiring_tries
    where tried_at > now() - interval '1 hour'
  ) >= 500 then
    return 'busy';
  end if;
  return 'ok';
end;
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
  applicant text := lower(btrim(payload ->> 'email'));
  verdict text;
  role_title text;
  role_question text;
  application uuid;
  old_cv text;
  emails text[];
begin
  -- One at a time per network, so the limits cannot be raced.
  perform pg_advisory_xact_lock(hashtext('hiring:' || ip));

  verdict := public.app_hiring_check(campaign, ip, applicant);
  if verdict <> 'ok' then
    raise exception 'hiring_%', verdict using errcode = 'P0001';
  end if;

  select title, question into role_title, role_question
  from public.app_hiring_campaigns where id = campaign;

  if role_question <> '' and btrim(coalesce(payload ->> 'note', '')) = '' then
    raise exception 'hiring_answer' using errcode = 'P0001';
  end if;

  insert into private.hiring_tries (ip_hash, campaign_id) values (ip, campaign);
  delete from private.hiring_tries where tried_at < now() - interval '2 days';

  select id, cv_path into application, old_cv
  from public.app_hiring_applications
  where campaign_id = campaign and lower(email) = applicant
  for update;

  if application is null then
    insert into public.app_hiring_applications (
      campaign_id, full_name, email, phone, city, link, note,
      cv_path, cv_name, cv_size, cv_type, ip_hash, user_agent
    ) values (
      campaign,
      btrim(payload ->> 'full_name'),
      applicant,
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
  else
    -- Sent again: the newer details and CV win; status and interviews stay.
    update public.app_hiring_applications set
      full_name = btrim(payload ->> 'full_name'),
      phone = coalesce(btrim(payload ->> 'phone'), ''),
      city = coalesce(btrim(payload ->> 'city'), ''),
      link = coalesce(btrim(payload ->> 'link'), ''),
      note = coalesce(payload ->> 'note', ''),
      cv_path = payload ->> 'cv_path',
      cv_name = payload ->> 'cv_name',
      cv_size = (payload ->> 'cv_size')::integer,
      cv_type = payload ->> 'cv_type',
      ip_hash = ip,
      user_agent = left(coalesce(payload ->> 'user_agent', ''), 300),
      notified_at = null
    where id = application;
  end if;

  insert into public.app_notifications (profile_id, kind, title, body, href)
  select w.profile_id,
    'hiring_application',
    case when old_cv is null then 'New application: ' else 'Updated application: ' end
      || btrim(payload ->> 'full_name'),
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
    'replaced_cv', old_cv,
    'emails', to_jsonb(emails)
  );
end;
$$;
