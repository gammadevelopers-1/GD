create or replace function public.app_sales_campaign_list()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_sales();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', c.id, 'name', c.name, 'profileName', c.profile_name,
      'leads', coalesce(n.leads, 0),
      'contacted', coalesce(n.contacted, 0),
      'replied', coalesce(n.replied, 0),
      'archived', c.archived_at is not null
    ) order by c.archived_at is not null, c.created_at desc)
    from public.app_sales_campaigns c
    left join lateral (
      select
        count(*) as leads,
        count(*) filter (where p.stage <> 'sourced') as contacted,
        count(*) filter (where p.stage in (
          'replied', 'meeting_booked', 'meeting_done', 'proposal_sent', 'won'
        )) as replied
      from public.app_sales_people p
      where p.campaign_id = c.id and p.archived_at is null
    ) n on true
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.app_sales_campaign_list() from public, anon, service_role;
grant execute on function public.app_sales_campaign_list() to authenticated;
