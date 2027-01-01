-- Interviews for hiring campaigns.
-- Each campaign carries an interview guide: how the process goes, and the
-- questions with what a good answer sounds like. Only people who see the
-- campaign read it; the public careers pages never do.
-- Each applicant gets interviews: who held it, when, a score out of 10, a
-- verdict, notes, notes per guide question, a video link and a transcript.
-- An interviewer sees other people's interviews of an applicant only after
-- adding their own, so nobody copies the first score. The Hiring tab sees all.

alter table public.app_hiring_campaigns
  add column interview_process text not null default ''
    check (char_length(interview_process) <= 4000),
  add column interview_guide jsonb not null default '[]'::jsonb
    check (
      jsonb_typeof(interview_guide) = 'array'
      and jsonb_array_length(interview_guide) <= 40
      and pg_column_size(interview_guide) <= 120000
    );

grant update (interview_process, interview_guide)
  on public.app_hiring_campaigns to authenticated;

create table public.app_hiring_interviews (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null
    references public.app_hiring_applications (id) on delete cascade,
  campaign_id uuid not null
    references public.app_hiring_campaigns (id) on delete cascade,
  interviewer_profile_id uuid references public.app_profiles (id) on delete set null,
  interviewer_client_id uuid references public.app_client_users (id) on delete set null,
  interviewer_name text not null default '' check (char_length(interviewer_name) <= 120),
  held_on date not null default current_date,
  score smallint not null check (score between 1 and 10),
  verdict text not null check (verdict in ('hire', 'maybe', 'no')),
  notes text not null default '' check (char_length(notes) <= 10000),
  video_link text not null default '' check (
    video_link = '' or (char_length(video_link) <= 1000 and video_link ~* '^https?://')
  ),
  transcript text not null default '' check (char_length(transcript) <= 200000),
  answers jsonb not null default '[]'::jsonb check (
    jsonb_typeof(answers) = 'array'
    and jsonb_array_length(answers) <= 40
    and pg_column_size(answers) <= 120000
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index app_hiring_interviews_application_idx
  on public.app_hiring_interviews (application_id, created_at);
create index app_hiring_interviews_campaign_idx
  on public.app_hiring_interviews (campaign_id);
create index app_hiring_interviews_profile_idx
  on public.app_hiring_interviews (interviewer_profile_id)
  where interviewer_profile_id is not null;
create index app_hiring_interviews_client_idx
  on public.app_hiring_interviews (interviewer_client_id)
  where interviewer_client_id is not null;

-- The campaign and the interviewer come from the database, never from the
-- browser: the campaign from the application, the interviewer from the
-- signed-in account, with their name kept in case the account goes.
create function private.app_hiring_interview_fill()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  name text;
begin
  if tg_op = 'INSERT' then
    select a.campaign_id into new.campaign_id
    from public.app_hiring_applications a
    where a.id = new.application_id;
    if new.campaign_id is null then
      raise exception 'hiring_missing' using errcode = 'P0001';
    end if;

    new.interviewer_profile_id := null;
    new.interviewer_client_id := null;
    select p.full_name into name from public.app_profiles p where p.id = me;
    if found then
      new.interviewer_profile_id := me;
    else
      select coalesce(nullif(c.full_name, ''), c.email) into name
      from public.app_client_users c where c.id = me;
      if not found then
        raise exception 'hiring_who' using errcode = '42501';
      end if;
      new.interviewer_client_id := me;
    end if;
    new.interviewer_name := left(coalesce(name, ''), 120);
    new.created_at := now();
  end if;
  new.updated_at := now();
  return new;
end;
$$;

create trigger app_hiring_interview_fill
  before insert or update on public.app_hiring_interviews
  for each row execute function private.app_hiring_interview_fill();

-- True when the signed-in person may still see the campaign and has added
-- their own interview of this applicant.
create function private.hiring_interviewed(application uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.app_hiring_interviews i
    where i.application_id = application
      and (
        i.interviewer_profile_id = (select auth.uid())
        or i.interviewer_client_id = (select auth.uid())
      )
      and private.hiring_access_level(i.campaign_id) is not null
  );
$$;

revoke all on function private.hiring_interviewed(uuid) from public, anon;
grant execute on function private.hiring_interviewed(uuid) to authenticated;

alter table public.app_hiring_interviews enable row level security;

create policy "Hiring interviews are read by the tab, the interviewer, and those who scored too"
  on public.app_hiring_interviews
  for select to authenticated
  using (
    (select private.can_see('hiring'))
    or interviewer_profile_id = (select auth.uid())
    or interviewer_client_id = (select auth.uid())
    or private.hiring_interviewed(application_id)
  );

create policy "Interviewers add their own interviews" on public.app_hiring_interviews
  for insert to authenticated
  with check (
    (
      interviewer_profile_id = (select auth.uid())
      or interviewer_client_id = (select auth.uid())
    )
    and (
      (select private.can_change('hiring'))
      or private.hiring_access_level(campaign_id) = 'write'
    )
  );

create policy "Interviewers change their own interviews" on public.app_hiring_interviews
  for update to authenticated
  using (
    (
      interviewer_profile_id = (select auth.uid())
      or interviewer_client_id = (select auth.uid())
    )
    and (
      (select private.can_change('hiring'))
      or private.hiring_access_level(campaign_id) = 'write'
    )
  )
  with check (
    interviewer_profile_id = (select auth.uid())
    or interviewer_client_id = (select auth.uid())
  );

create policy "Interviewers and the tab delete interviews" on public.app_hiring_interviews
  for delete to authenticated
  using (
    (select private.can_change('hiring'))
    or (
      (
        interviewer_profile_id = (select auth.uid())
        or interviewer_client_id = (select auth.uid())
      )
      and private.hiring_access_level(campaign_id) = 'write'
    )
  );

revoke all on public.app_hiring_interviews from public, anon, authenticated;
grant select, delete on public.app_hiring_interviews to authenticated;
grant insert (application_id, held_on, score, verdict, notes, video_link, transcript, answers)
  on public.app_hiring_interviews to authenticated;
grant update (held_on, score, verdict, notes, video_link, transcript, answers)
  on public.app_hiring_interviews to authenticated;

-- How many interviews each applicant of a campaign has, including the ones
-- this person cannot see yet, so the screen can say they are waiting.
create function public.app_hiring_interview_counts(campaign uuid)
returns table (application_id uuid, interviews integer)
language sql
stable
security definer
set search_path = ''
as $$
  select i.application_id, count(*)::integer
  from public.app_hiring_interviews i
  where i.campaign_id = campaign
    and (
      (select private.can_see('hiring'))
      or private.hiring_access_level(campaign) is not null
    )
  group by i.application_id;
$$;

revoke all on function public.app_hiring_interview_counts(uuid) from public, anon;
grant execute on function public.app_hiring_interview_counts(uuid) to authenticated;
