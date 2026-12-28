-- Many leads given to someone in one go are one alert, not one for each lead.

create function private.sales_give(target uuid, new_owner uuid)
returns boolean
language plpgsql
set search_path = ''
as $$
begin
  if new_owner is null or not private.in_sales(new_owner) then
    raise exception 'That person does not have access to Sales.' using errcode = 'P0001';
  end if;
  update public.app_sales_people p set owner_id = new_owner
  where p.id = target and p.archived_at is null and p.owner_id is distinct from new_owner;
  if not found then return false; end if;
  perform private.sales_log(target, 'owner', 'Owner is now ' || private.sales_name(new_owner));
  return true;
end;
$$;

create function private.sales_tell_owner(new_owner uuid, given uuid[])
returns void
language sql
set search_path = ''
as $$
  select private.sales_tell(
    array[new_owner], 'sales_step',
    case when count(*) = 1 then min(coalesce(nullif(p.full_name, ''), 'A lead')) || ' is your lead now'
      else count(*) || ' leads are yours now' end,
    null,
    case when count(*) = 1 then '/sales/people/' || min(p.id::text)
      -- One campaign opens that campaign, a mix opens the Pipeline.
      when count(distinct p.campaign_id) = 1 and count(p.campaign_id) = count(*)
        then '/sales/campaigns/' || min(p.campaign_id::text) || '?owner=' || new_owner
      else '/sales/pipeline?owner=' || new_owner end
  )
  from public.app_sales_people p
  where p.id = any(given)
  having count(*) > 0;
$$;

revoke all on function private.sales_give(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function private.sales_tell_owner(uuid, uuid[]) from public, anon, authenticated, service_role;

create or replace function public.app_sales_set_owner(target uuid, new_owner uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_sales('write');
  perform private.sales_guard(target);
  if private.sales_give(target, new_owner) then
    perform private.sales_tell_owner(new_owner, array[target]);
  end if;
end;
$$;

create or replace function private.sales_apply(target uuid, change jsonb)
returns void
language plpgsql
set search_path = ''
as $$
begin
  case change ->> 'kind'
    when 'stage' then
      perform private.sales_move(target, change ->> 'value', coalesce(change -> 'fields', '{}'::jsonb));
    when 'temperature' then perform public.app_sales_set_temperature(target, change ->> 'value');
    when 'owner' then perform private.sales_give(target, (change ->> 'value')::uuid);
    when 'star' then perform public.app_sales_set_star(target, change ->> 'value' = 'on');
    when 'profile' then
      update public.app_sales_people set profile_id = nullif(change ->> 'value', '')::uuid where id = target;
    when 'campaign' then
      update public.app_sales_people set campaign_id = nullif(change ->> 'value', '')::uuid where id = target;
  end case;
end;
$$;

create or replace function public.app_sales_bulk(targets uuid[], change jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  target uuid;
  step jsonb;
  steps jsonb := case when change ->> 'kind' = 'many' then change -> 'changes' else jsonb_build_array(change) end;
  new_owner uuid;
  moves boolean;
  given uuid[] := '{}';
  changed integer := 0;
  failed integer := 0;
  problem text;
begin
  perform private.require_sales('write');
  if change ->> 'kind' = 'remove' then perform private.require_sales('setup'); end if;
  select (s ->> 'value')::uuid into new_owner from jsonb_array_elements(steps) s where s ->> 'kind' = 'owner' limit 1;

  foreach target in array targets[1:1000] loop
    -- A lead that refuses one change keeps none of them.
    begin
      perform private.sales_guard(target);
      if change ->> 'kind' = 'remove' then
        perform public.app_sales_remove_person(target);
      else
        moves := new_owner is not null and exists (
          select 1 from public.app_sales_people p
          where p.id = target and p.archived_at is null and p.owner_id is distinct from new_owner
        );
        for step in select * from jsonb_array_elements(steps) loop
          perform private.sales_apply(target, step);
        end loop;
        if moves then given := given || target; end if;
      end if;
      changed := changed + 1;
    exception when raise_exception then
      failed := failed + 1;
      problem := coalesce(problem, sqlerrm);
    end;
  end loop;
  perform private.sales_tell_owner(new_owner, given);
  return jsonb_build_object('changed', changed, 'failed', failed, 'problem', problem);
end;
$$;
