-- We hire in Lahore only (Ghulam, 2 Jan 2027).
-- The careers form and the dashboard's "Add applicant" now ask for the city
-- and refuse any city but Lahore. The database refuses it too, here.
-- Applications from before this have no city: they stay, and the dashboard
-- still shows them.
--
-- Apply this AFTER the site is live with the city field. The form before it
-- sends no city, so every application from it would be refused.
--
-- Both functions are the ones from 202701010006 and 202701010007 with one
-- check added after the Pakistan check; nothing else in them changed.

create or replace function private.hiring_in_lahore(city text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select lower(btrim(coalesce(city, ''))) = 'lahore';
$$;

CREATE OR REPLACE FUNCTION public.app_hiring_apply(payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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

  -- Pakistan only: the site sends every number as "+92 ...".
  if not private.hiring_from_pakistan(payload ->> 'phone') then
    raise exception 'hiring_abroad' using errcode = 'P0001';
  end if;

  -- Lahore only: both forms send the city picked from their list.
  if not private.hiring_in_lahore(payload ->> 'city') then
    raise exception 'hiring_city' using errcode = 'P0001';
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
$function$;

CREATE OR REPLACE FUNCTION public.app_hiring_add(payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  campaign uuid := (payload ->> 'campaign_id')::uuid;
  person uuid := (payload ->> 'added_by')::uuid;
  applicant text := lower(btrim(payload ->> 'email'));
  person_name text;
  application uuid;
  old_cv text;
begin
  if person is null or not private.has_tab(person, 'hiring', 'write') then
    raise exception 'hiring_denied' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.app_hiring_campaigns where id = campaign) then
    raise exception 'hiring_missing' using errcode = 'P0001';
  end if;
  if not private.hiring_from_pakistan(payload ->> 'phone') then
    raise exception 'hiring_abroad' using errcode = 'P0001';
  end if;

  -- Lahore only: both forms send the city picked from their list.
  if not private.hiring_in_lahore(payload ->> 'city') then
    raise exception 'hiring_city' using errcode = 'P0001';
  end if;

  select coalesce(nullif(btrim(p.full_name), ''), '') into person_name
  from public.app_profiles p where p.id = person;

  select id, cv_path into application, old_cv
  from public.app_hiring_applications
  where campaign_id = campaign and lower(email) = applicant
  for update;

  if application is null then
    insert into public.app_hiring_applications (
      campaign_id, full_name, email, phone, city, link, note,
      cv_path, cv_name, cv_size, cv_type, added_by, added_by_name
    ) values (
      campaign,
      btrim(payload ->> 'full_name'),
      applicant,
      btrim(payload ->> 'phone'),
      coalesce(btrim(payload ->> 'city'), ''),
      coalesce(btrim(payload ->> 'link'), ''),
      coalesce(payload ->> 'note', ''),
      payload ->> 'cv_path',
      payload ->> 'cv_name',
      (payload ->> 'cv_size')::integer,
      payload ->> 'cv_type',
      person,
      left(coalesce(person_name, ''), 120)
    )
    returning id into application;
  else
    -- Already applied: the newer CV and details win, blanks keep what was
    -- there; status, interviews and emails stay.
    update public.app_hiring_applications set
      full_name = btrim(payload ->> 'full_name'),
      phone = btrim(payload ->> 'phone'),
      city = coalesce(nullif(btrim(payload ->> 'city'), ''), city),
      link = coalesce(nullif(btrim(payload ->> 'link'), ''), link),
      note = coalesce(nullif(payload ->> 'note', ''), note),
      cv_path = payload ->> 'cv_path',
      cv_name = payload ->> 'cv_name',
      cv_size = (payload ->> 'cv_size')::integer,
      cv_type = payload ->> 'cv_type'
    where id = application;
  end if;

  return jsonb_build_object('id', application, 'replaced_cv', old_cv);
end;
$function$;
