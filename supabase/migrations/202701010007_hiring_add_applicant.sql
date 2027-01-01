-- Add an applicant from the dashboard (Ghulam, 1 Jan 2027): for people who
-- send their CV on WhatsApp or anywhere else. The same details and the same
-- Pakistan rule as the careers page. No spam limit, no answer needed, and the
-- role may be closed. Only people with Write on the Hiring tab.

alter table public.app_hiring_applications
  add column if not exists added_by uuid
    references public.app_profiles(id) on delete set null,
  add column if not exists added_by_name text not null default ''
    check (length(added_by_name) <= 120);

create or replace function public.app_hiring_add(payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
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
$$;

revoke all on function public.app_hiring_add(jsonb) from public, anon, authenticated;
grant execute on function public.app_hiring_add(jsonb) to service_role;
