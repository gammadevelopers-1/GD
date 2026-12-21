-- Supabase blocks a delete with no where clause from the API, which stopped every push.
create or replace function public.app_push_claim(kinds text[])
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  found jsonb;
begin
  delete from public.app_push_devices d
  where not exists (select 1 from auth.sessions s where s.id = d.session_id);

  with taken as (
    update public.app_notifications n set pushed_at = now()
    where n.pushed_at is null
    returning n.*
  ), missed as (
    delete from public.app_push_retries x where true returning x.notification_id, x.device_id
  ), waiting as (
    select t.id, t.profile_id, t.kind, t.title, t.body, t.href, t.created_at, t.read_at,
      public.app_push_devices_of(t.profile_id) as devices
    from taken t
    union all
    select n.id, n.profile_id, n.kind, n.title, n.body, n.href, n.created_at, n.read_at,
      (select coalesce(jsonb_agg(d.item), '[]'::jsonb)
        from jsonb_array_elements(public.app_push_devices_of(n.profile_id)) d(item)
        join missed x on x.notification_id = n.id and x.device_id = (d.item ->> 'id')::uuid)
    from public.app_notifications n
    where n.id in (select x.notification_id from missed x)
  ), ready as (
    select w.* from waiting w
    where w.kind = any(app_push_claim.kinds) and w.read_at is null
      and w.created_at > now() - interval '1 hour'
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id, 'kind', r.kind, 'title', r.title, 'body', r.body, 'href', r.href, 'devices', r.devices
  ) order by r.created_at), '[]'::jsonb)
  into found
  from ready r where r.devices <> '[]'::jsonb;

  return found;
end;
$function$;
