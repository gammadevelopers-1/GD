-- Sales: an archived campaign can be deleted for good, with its leads,
-- their calls, notes and files. It returns the stored file paths so the
-- app can remove the files from storage.

create or replace function public.app_sales_delete_campaign(target uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.app_sales_campaigns;
  paths jsonb;
begin
  perform private.require_sales('setup');
  select * into c from public.app_sales_campaigns x where x.id = target for update;
  if c.id is null then
    raise exception 'This campaign is no longer here.' using errcode = 'P0001';
  end if;
  if c.archived_at is null then
    raise exception 'Archive the campaign first.' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.app_sales_meetings m
    join public.app_sales_people p on p.id = m.person_id
    where p.campaign_id = target and m.status = 'booked' and m.ends_at > now()
  ) then
    raise exception 'Someone in this campaign has a call booked. Cancel it first.' using errcode = 'P0001';
  end if;

  select coalesce(jsonb_agg(f.storage_path), '[]'::jsonb) into paths
  from public.app_sales_files f
  join public.app_sales_people p on p.id = f.person_id
  where p.campaign_id = target and f.storage_path is not null;

  delete from public.app_sales_people where campaign_id = target;
  delete from public.app_sales_campaigns where id = target;
  return paths;
end;
$$;

revoke all on function public.app_sales_delete_campaign(uuid) from public, anon, service_role;
grant execute on function public.app_sales_delete_campaign(uuid) to authenticated;

drop policy if exists "sales_files_delete" on storage.objects;
create policy "sales_files_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'app-sales-files' and (select private.can_sell()));
