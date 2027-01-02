-- Any number of questions on the apply form, each required or optional.
-- Campaigns and applications from before have null here:
-- they keep their one question, and the note is the answer to it.

alter table public.app_hiring_campaigns
  add column questions jsonb check (
    jsonb_typeof(questions) = 'array'
    and jsonb_array_length(questions) <= 20
    and length(questions::text) <= 24000
  );
grant insert (questions), update (questions)
  on public.app_hiring_campaigns to authenticated;

-- [{"question": "...", "answer": "..."}], with the question as it was asked.
alter table public.app_hiring_applications
  add column answers jsonb check (jsonb_typeof(answers) = 'array');

create function private.hiring_questions(questions jsonb, question text)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select coalesce(questions, case when coalesce(question, '') = '' then '[]'::jsonb
    else jsonb_build_array(jsonb_build_object(
      'id', 'first', 'text', question, 'required', true)) end);
$$;

-- What was sent, matched to the questions by id and kept in their order.
-- Missing is true when a required one has no answer.
create function private.hiring_answers(
  questions jsonb,
  given jsonb,
  out answers jsonb,
  out missing boolean
)
language sql
immutable
set search_path = ''
as $$
  select
    coalesce(jsonb_agg(
      jsonb_build_object('question', q.item ->> 'text', 'answer', a.answer)
      order by q.place
    ) filter (where a.answer <> ''), '[]'::jsonb),
    coalesce(bool_or(
      q.item -> 'required' = 'true' and coalesce(a.answer, '') = ''
    ), false)
  from jsonb_array_elements(questions) with ordinality q(item, place)
  left join lateral (
    select btrim(left(g ->> 'answer', 3000), E' \n\t') as answer
    from jsonb_array_elements(given) g
    where g ->> 'id' = q.item ->> 'id'
    limit 1
  ) a on true;
$$;
revoke all on function
  private.hiring_questions(jsonb, text), private.hiring_answers(jsonb, jsonb)
from public, anon, authenticated;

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
    'questions', private.hiring_questions(c.questions, c.question),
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
  applicant text := lower(btrim(payload ->> 'email'));
  verdict text;
  role_title text;
  role_questions jsonb;
  given jsonb := payload -> 'answers';
  missing boolean;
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

  select title, private.hiring_questions(questions, question)
    into role_title, role_questions
  from public.app_hiring_campaigns where id = campaign;

  -- A page opened before this change sends one answer, as the note.
  if jsonb_typeof(given) = 'array' then
    select a.answers, a.missing into given, missing
    from private.hiring_answers(role_questions, given) a;
  else
    given := null;
    missing := btrim(coalesce(payload ->> 'note', '')) = ''
      and role_questions @> '[{"required": true}]';
  end if;
  if missing then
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
      campaign_id, full_name, email, phone, city, link, note, answers,
      cv_path, cv_name, cv_size, cv_type, ip_hash, user_agent
    ) values (
      campaign,
      btrim(payload ->> 'full_name'),
      applicant,
      coalesce(btrim(payload ->> 'phone'), ''),
      coalesce(btrim(payload ->> 'city'), ''),
      coalesce(btrim(payload ->> 'link'), ''),
      coalesce(payload ->> 'note', ''),
      given,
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
      answers = given,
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
    'question', coalesce(role_questions -> 0 ->> 'text', ''),
    'answers', given,
    'replaced_cv', old_cv,
    'emails', to_jsonb(emails)
  );
end;
$$;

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
  role_questions jsonb;
  old_question text;
  given jsonb := payload -> 'answers';
begin
  if person is null or not private.has_tab(person, 'hiring', 'write') then
    raise exception 'hiring_denied' using errcode = 'P0001';
  end if;
  select private.hiring_questions(questions, question), question
    into role_questions, old_question
  from public.app_hiring_campaigns where id = campaign;
  if not found then
    raise exception 'hiring_missing' using errcode = 'P0001';
  end if;
  -- Answers are never required here: whoever adds them may not have any.
  if jsonb_typeof(given) = 'array' then
    select a.answers into given
    from private.hiring_answers(role_questions, given) a;
  else
    given := null;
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
      campaign_id, full_name, email, phone, city, link, note, answers,
      cv_path, cv_name, cv_size, cv_type, added_by, added_by_name
    ) values (
      campaign,
      btrim(payload ->> 'full_name'),
      applicant,
      btrim(payload ->> 'phone'),
      coalesce(btrim(payload ->> 'city'), ''),
      coalesce(btrim(payload ->> 'link'), ''),
      coalesce(payload ->> 'note', ''),
      given,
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
      note = case
        when given is not null and answers is null and old_question <> ''
          then coalesce(payload ->> 'note', '')
        else coalesce(nullif(payload ->> 'note', ''), note)
      end,
      answers = case
        when given is null then answers
        when given <> '[]' then given
        when answers is null and old_question <> '' and note <> ''
          then jsonb_build_array(jsonb_build_object(
            'question', old_question, 'answer', note))
        else coalesce(answers, '[]')
      end,
      cv_path = payload ->> 'cv_path',
      cv_name = payload ->> 'cv_name',
      cv_size = (payload ->> 'cv_size')::integer,
      cv_type = payload ->> 'cv_type'
    where id = application;
  end if;

  return jsonb_build_object('id', application, 'replaced_cv', old_cv);
end;
$$;
