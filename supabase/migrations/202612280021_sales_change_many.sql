-- Several changes on the picked leads in one go, and how many leads each stage has.

create function private.sales_apply(target uuid, change jsonb)
returns void
language plpgsql
set search_path = ''
as $$
begin
  case change ->> 'kind'
    when 'stage' then
      perform private.sales_move(target, change ->> 'value', coalesce(change -> 'fields', '{}'::jsonb));
    when 'temperature' then perform public.app_sales_set_temperature(target, change ->> 'value');
    when 'owner' then perform public.app_sales_set_owner(target, (change ->> 'value')::uuid);
    when 'star' then perform public.app_sales_set_star(target, change ->> 'value' = 'on');
    when 'profile' then
      update public.app_sales_people set profile_id = nullif(change ->> 'value', '')::uuid where id = target;
    when 'campaign' then
      update public.app_sales_people set campaign_id = nullif(change ->> 'value', '')::uuid where id = target;
  end case;
end;
$$;

revoke all on function private.sales_apply(uuid, jsonb) from public, anon, authenticated, service_role;

create or replace function public.app_sales_bulk(targets uuid[], change jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  target uuid;
  step jsonb;
  changed integer := 0;
  failed integer := 0;
  problem text;
begin
  perform private.require_sales('write');
  if change ->> 'kind' = 'remove' then perform private.require_sales('setup'); end if;

  foreach target in array targets[1:1000] loop
    -- A lead that refuses one change keeps none of them.
    begin
      perform private.sales_guard(target);
      if change ->> 'kind' = 'remove' then
        perform public.app_sales_remove_person(target);
      elsif change ->> 'kind' = 'many' then
        for step in select * from jsonb_array_elements(change -> 'changes') loop
          perform private.sales_apply(target, step);
        end loop;
      else
        perform private.sales_apply(target, change);
      end if;
      changed := changed + 1;
    exception when raise_exception then
      failed := failed + 1;
      problem := coalesce(problem, sqlerrm);
    end;
  end loop;
  return jsonb_build_object('changed', changed, 'failed', failed, 'problem', problem);
end;
$$;

create or replace function public.app_sales_leads(
  filters jsonb default '{}'::jsonb, sort text default 'newest', skip integer default 0, take integer default 50
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  by_stage jsonb;
begin
  perform private.require_sales('sales_campaigns sales_pipeline');
  perform private.sales_wake();
  filters := private.sales_scope(filters);
  -- Every stage, also when the list shows only one of them.
  select coalesce(jsonb_object_agg(s.stage, s.leads), '{}'::jsonb) into by_stage
  from (
    select p.stage, count(*) as leads from public.app_sales_people p
    where private.sales_matches(p, filters - 'stage')
    group by p.stage
  ) s;
  return jsonb_build_object(
    'stages', by_stage,
    'total', (
      select coalesce(sum(s.value::integer), 0) from jsonb_each_text(by_stage) s
      where (filters ->> 'stage' is null or s.key = filters ->> 'stage')
        and (s.key <> 'dormant' or filters ? 'stage' or filters ? 'search')
    ),
    'dormant', case when filters ? 'stage' or filters ? 'search' then 0
      else coalesce((by_stage ->> 'dormant')::integer, 0) end,
    'rows', coalesce((
      select jsonb_agg(private.sales_person_json(p) order by hit.place)
      from (
        select p.*, row_number() over (order by
          p.starred_at is null,
          case when sort = 'newest' then p.starred_at is null or coalesce(private.sales_flag(p), '') <> 'no_show' end,
          case when sort = 'newest' then p.starred_at end desc nulls last,
          case when sort = 'name' then lower(p.full_name) end,
          case when sort = 'company' then lower(p.company) end,
          case when sort = 'stage' then private.sales_rank(p.stage) end desc,
          case when sort = 'moved' then p.stage_at end desc,
          coalesce(p.imported_at, p.created_at) desc, p.import_row, p.created_at desc, p.id
        ) as place
        from public.app_sales_people p
        where private.sales_matches(p, filters) and private.sales_shown(p, filters)
        order by place
        offset greatest(skip, 0) limit least(greatest(take, 1), 1000)
      ) hit
      join public.app_sales_people p on p.id = hit.id
    ), '[]'::jsonb)
  );
end;
$$;
