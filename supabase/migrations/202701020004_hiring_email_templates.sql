-- Every email a candidate gets can have the campaign's own wording:
-- {"invite": {"subject": "...", "body": "..."}, "booked": {...}, ...}.
-- A missing one uses the words in the app. This replaces the two invite
-- columns from 202701020002.

alter table public.app_hiring_campaigns
  add column emails jsonb not null default '{}' check (
    jsonb_typeof(emails) = 'object' and length(emails::text) <= 60000
  );

update public.app_hiring_campaigns
set emails = jsonb_build_object('invite', jsonb_build_object(
  'subject', invite_subject, 'body', invite_body))
where invite_subject <> '' or invite_body <> '';

alter table public.app_hiring_campaigns
  drop column invite_subject,
  drop column invite_body;
grant update (emails) on public.app_hiring_campaigns to authenticated;

create or replace function public.app_hiring_booking_get(
  wanted text,
  by_id boolean default false
)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', b.id, 'token', b.token, 'status', b.status,
    'applicationId', b.application_id, 'campaignId', b.campaign_id,
    'interviewerId', b.interviewer_id, 'interviewerKind', b.interviewer_kind,
    'interviewerName', b.interviewer_name,
    'interviewerEmail', coalesce(
      (select u.email::text from auth.users u where u.id = b.interviewer_id), ''),
    'durationMinutes', b.duration_minutes, 'timezone', b.timezone,
    'fromDate', b.from_date, 'toDate', b.to_date, 'weekdays', to_jsonb(b.weekdays),
    'dayFrom', b.day_from, 'dayTo', b.day_to, 'message', b.message,
    'startsAt', b.starts_at, 'endsAt', b.ends_at,
    'googleEventId', b.google_event_id, 'meetUrl', b.meet_url,
    'createdBy', b.created_by,
    'candidateName', a.full_name, 'candidateEmail', a.email,
    'role', c.title, 'roleOpen', c.is_open,
    'usesHours', b.uses_hours,
    'hours', (select h.hours from public.app_hiring_hours h
      where h.campaign_id = b.campaign_id and h.person_id = b.interviewer_id),
    'senderName', private.hiring_sender(b.campaign_id),
    'emails', c.emails
  )
  from public.app_hiring_bookings b
  join public.app_hiring_applications a on a.id = b.application_id
  join public.app_hiring_campaigns c on c.id = b.campaign_id
  where case when by_id then b.id::text = wanted else b.token = wanted end
  limit 1;
$$;
