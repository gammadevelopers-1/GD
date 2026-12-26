-- "Forgot password" works for clients too, not only for the team.

create or replace function public.app_password_reset_ask(address text, ip text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  wanted text := lower(btrim(coalesce(address, '')));
  account record;
begin
  delete from public.app_password_resets r where r.asked_at < now() - interval '1 day';

  if (select count(*) from public.app_password_resets r
      where r.ip_key = ip and r.asked_at > now() - interval '1 hour') >= 20
    or (select count(*) from public.app_password_resets r
      where r.email_key = wanted and r.asked_at > now() - interval '1 hour') >= 5
    or exists (select 1 from public.app_password_resets r
      where r.email_key = wanted and r.asked_at > now() - interval '1 minute')
  then
    return null;
  end if;

  insert into public.app_password_resets (email_key, ip_key) values (wanted, ip);

  select p.id, u.email, p.full_name into account
  from auth.users u
  join public.app_profiles p on p.id = u.id
  where lower(u.email) = wanted and p.is_active and p.archived_at is null;

  if account.id is not null then
    update public.app_profiles p set password_link_pending = true where p.id = account.id;
    return jsonb_build_object(
      'id', account.id, 'email', account.email, 'name', account.full_name
    );
  end if;

  select c.id, u.email, coalesce(nullif(c.full_name, ''), u.email) as full_name into account
  from auth.users u
  join public.app_client_users c on c.id = u.id
  where lower(u.email) = wanted and c.archived_at is null;

  if account.id is null then
    return null;
  end if;

  update public.app_client_users c set password_link_pending = true where c.id = account.id;
  return jsonb_build_object(
    'id', account.id, 'email', account.email, 'name', account.full_name, 'client', true
  );
end;
$$;
