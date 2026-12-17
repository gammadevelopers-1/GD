alter table public.app_sales_meetings add column if not exists share_token text;

create unique index if not exists app_sales_meetings_share_idx
  on public.app_sales_meetings (share_token) where share_token is not null;

create or replace function private.sales_meeting_json(m public.app_sales_meetings)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', m.id, 'personId', m.person_id,
    'startsAt', m.starts_at, 'endsAt', m.ends_at, 'status', m.status,
    'host', private.sales_name(m.host_id), 'bookedBy', private.sales_name(m.booked_by),
    'context', m.context, 'brief', m.brief, 'notes', m.notes, 'outcome', m.outcome,
    'savedAt', m.saved_at, 'savedBy', private.sales_name(m.saved_by),
    'cancelReason', m.cancel_reason,
    'meetUrl', m.meet_url, 'googleLink', m.google_link,
    'syncState', m.sync_state, 'syncError', m.sync_error,
    'shareToken', m.share_token,
    'name', p.full_name, 'company', p.company, 'temperature', p.temperature,
    'timezone', p.timezone, 'email', p.email
  )
  from public.app_sales_people p where p.id = m.person_id;
$$;

create or replace function public.app_sales_share_brief(target uuid, turn_on boolean)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.app_sales_meetings;
begin
  perform private.require_sales();
  select * into m from public.app_sales_meetings where id = target for update;
  if m.id is null then
    raise exception 'This meeting is no longer here.' using errcode = 'P0001';
  end if;

  if turn_on then
    if m.share_token is null then
      update public.app_sales_meetings
      set share_token = replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')
      where id = target
      returning * into m;
      perform private.sales_log(m.person_id, 'meeting', 'Share link made by ' || private.actor_name(), null, m.id);
    end if;
    return m.share_token;
  end if;

  if m.share_token is not null then
    update public.app_sales_meetings set share_token = null where id = target;
    perform private.sales_log(m.person_id, 'meeting', 'Share link turned off by ' || private.actor_name(), null, m.id);
  end if;
  return null;
end;
$$;

create or replace function public.app_sales_shared_brief(token text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', m.id,
    'startsAt', m.starts_at, 'endsAt', m.ends_at, 'status', m.status,
    'host', private.sales_name(m.host_id),
    'meetUrl', m.meet_url,
    'brief', m.brief,
    'name', p.full_name, 'company', p.company,
    'roleKind', p.role_kind, 'jobTitle', p.job_title,
    'leadTimezone', p.timezone,
    'timezone', (select s.timezone from public.app_sales_settings s where s.id)
  )
  from public.app_sales_meetings m
  join public.app_sales_people p on p.id = m.person_id and p.archived_at is null
  where token ~ '^[0-9a-f]{64}$' and m.share_token = token;
$$;

revoke all on function public.app_sales_share_brief(uuid, boolean) from public, anon, service_role;
grant execute on function public.app_sales_share_brief(uuid, boolean) to authenticated;

revoke all on function public.app_sales_shared_brief(text) from public, anon, authenticated;
grant execute on function public.app_sales_shared_brief(text) to service_role;
