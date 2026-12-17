alter table public.app_sales_people add column if not exists share_token text;

create unique index if not exists app_sales_people_share_idx
  on public.app_sales_people (share_token)
  where share_token is not null;

create or replace function private.sales_person_json(p public.app_sales_people)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select private.sales_card(p) || jsonb_build_object(
    'chatUrl', p.chat_url, 'email', p.email, 'phone', p.phone, 'location', p.location,
    'timezone', p.timezone, 'background', p.background, 'reason', p.reason,
    'replySummary', p.reply_summary, 'offered', p.offered,
    'companyLinkedinUrl', p.company_linkedin_url, 'companyWebsite', p.company_website,
    'callPrep', p.call_prep, 'starred', p.starred_at is not null,
    'profileId', p.profile_id, 'campaignId', p.campaign_id, 'ownerId', p.owner_id,
    'lastMessageOn', p.last_message_on, 'proposalSentOn', p.proposal_sent_on,
    'wonOn', p.won_on, 'lostOn', p.lost_on, 'missing', private.sales_missing(p),
    'shareToken', p.share_token
  );
$$;

create or replace function public.app_sales_share_notes(target uuid, turn_on boolean)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.app_sales_people;
begin
  perform private.require_sales();
  select * into p from public.app_sales_people
  where id = target and archived_at is null
  for update;
  if p.id is null then
    raise exception 'This lead is no longer here.' using errcode = 'P0001';
  end if;

  if turn_on then
    if p.share_token is null then
      update public.app_sales_people
      set share_token = replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')
      where id = target
      returning * into p;
      perform private.sales_log(p.id, 'note', 'Share link for the notes made by ' || private.actor_name());
    end if;
    return p.share_token;
  end if;

  if p.share_token is not null then
    update public.app_sales_people set share_token = null where id = target;
    perform private.sales_log(p.id, 'note', 'Share link for the notes turned off by ' || private.actor_name());
  end if;
  return null;
end;
$$;

create or replace function public.app_sales_shared_notes(token text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p.id,
    'name', p.full_name, 'company', p.company,
    'roleKind', p.role_kind, 'jobTitle', p.job_title,
    'location', p.location,
    'notes', p.notes,
    'replySummary', coalesce(p.reply_summary, ''),
    'callPrep', coalesce(p.call_prep, ''),
    'fileCount', (
      select count(*) from public.app_sales_files f
      where f.person_id = p.id and f.meeting_id is null and f.storage_path is not null
    ),
    'meeting', (
      select jsonb_build_object(
        'startsAt', m.starts_at, 'endsAt', m.ends_at,
        'host', private.sales_name(m.host_id)
      )
      from public.app_sales_meetings m
      where m.person_id = p.id and m.status = 'booked' and m.ends_at > now()
      order by m.starts_at
      limit 1
    ),
    'timezone', (select s.timezone from public.app_sales_settings s where s.id)
  )
  from public.app_sales_people p
  where token ~ '^[0-9a-f]{64}$' and p.share_token = token and p.archived_at is null;
$$;

revoke all on function public.app_sales_share_notes(uuid, boolean) from public, anon, service_role;
grant execute on function public.app_sales_share_notes(uuid, boolean) to authenticated;

revoke all on function public.app_sales_shared_notes(text) from public, anon, authenticated;
grant execute on function public.app_sales_shared_notes(text) to service_role;
