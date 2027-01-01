-- CVs up to 30 MB (Ghulam, 1 Jan 2027). The browser sends the file straight
-- to storage (incoming/<id>), past the host's 4.5 MB request limit; the
-- server then checks what it really is and files it under the campaign.

-- Any type may land in incoming/: the server decides from the contents and
-- stores the filed copy with the right type.
update storage.buckets
set file_size_limit = 30 * 1024 * 1024,
    allowed_mime_types = null
where id = 'hiring-cvs';

alter table private.hiring_tries
  add column if not exists kind text not null default 'apply';

-- Applications count against the spam limit; upload starts have their own.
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
  if (
    select count(*) from private.hiring_tries
    where kind = 'apply' and ip_hash = ip and tried_at > now() - interval '1 hour'
  ) >= 20
  or (
    select count(*) from private.hiring_tries
    where kind = 'apply' and ip_hash = ip and tried_at > now() - interval '1 day'
  ) >= 100
  or (
    select count(*) from private.hiring_tries
    where kind = 'apply' and tried_at > now() - interval '1 hour'
  ) >= 500 then
    return 'busy';
  end if;
  return 'ok';
end;
$$;

-- Before the browser gets an upload link: the role must be open, and one
-- network cannot start more than 40 uploads an hour (2,000 for the site).
create or replace function public.app_hiring_upload_start(campaign uuid, ip text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtext('hiring-upload:' || ip));
  if not exists (
    select 1 from public.app_hiring_campaigns where id = campaign and is_open
  ) then
    return 'closed';
  end if;
  if (
    select count(*) from private.hiring_tries
    where kind = 'upload' and ip_hash = ip and tried_at > now() - interval '1 hour'
  ) >= 40
  or (
    select count(*) from private.hiring_tries
    where kind = 'upload' and tried_at > now() - interval '1 hour'
  ) >= 2000 then
    return 'busy';
  end if;
  insert into private.hiring_tries (ip_hash, campaign_id, kind)
  values (ip, campaign, 'upload');
  return 'ok';
end;
$$;

revoke all on function public.app_hiring_upload_start(uuid, text)
  from public, anon, authenticated;
grant execute on function public.app_hiring_upload_start(uuid, text)
  to service_role;

alter table public.app_hiring_applications
  drop constraint if exists app_hiring_applications_cv_size_check;
alter table public.app_hiring_applications
  add constraint app_hiring_applications_cv_size_check
  check (cv_size > 0 and cv_size <= 30 * 1024 * 1024);
