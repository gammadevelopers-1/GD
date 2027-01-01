-- We hire from Pakistan only (Ghulam, 1 Jan 2027).
-- The careers form refuses a phone number that is not Pakistani and stores it
-- as "+92 ...". Older applications with a number from abroad stay in the
-- database, but the dashboard no longer shows them, and the careers mailbox
-- stops collecting their emails.

create or replace function private.hiring_from_pakistan(phone text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(btrim(phone), '') like '+92%';
$$;

grant execute on function private.hiring_from_pakistan(text) to authenticated;

drop policy if exists "Only applicants from Pakistan show"
  on public.app_hiring_applications;
create policy "Only applicants from Pakistan show"
  on public.app_hiring_applications
  as restrictive
  for select
  to authenticated
  using (private.hiring_from_pakistan(phone));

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

CREATE OR REPLACE FUNCTION public.app_hiring_mail_targets()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object(
    'emails', coalesce((
      select jsonb_agg(distinct lower(a.email))
      from public.app_hiring_applications a
      where private.hiring_from_pakistan(a.phone)), '[]'::jsonb),
    'threads', coalesce((
      select jsonb_object_agg(t.thread_id, t.candidate_email)
      from (
        select distinct on (thread_id) thread_id, candidate_email
        from public.app_hiring_mail order by thread_id, sent_at
      ) t), '{}'::jsonb)
  );
$function$;
