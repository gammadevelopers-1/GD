-- Leads that missed a meeting before today and have nothing planned get their follow ups.
do $$
declare
  m public.app_sales_meetings;
begin
  for m in
    select distinct on (x.person_id) x.* from public.app_sales_meetings x
    join public.app_sales_people p on p.id = x.person_id and p.archived_at is null
    where x.status = 'no_show' and private.sales_flag(p) = 'no_show' and private.sales_next_due(p.id) is null
    order by x.person_id, x.starts_at desc
  loop
    perform private.sales_rebook(m);
  end loop;
end;
$$;
