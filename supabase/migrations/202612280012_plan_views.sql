-- Planning by quarter (the company), by week (the sprint) and by day (only for yourself).

alter table public.app_plan_cards
  add column span text not null default 'week' check (span in ('quarter', 'week', 'day')),
  -- Shown as a colour. Empty is no priority.
  add column priority text not null default '' check (priority in ('', 'yellow', 'red')),
  drop constraint app_plan_cards_week_check,
  -- "week" is the first day of the quarter or week, or the day itself.
  add constraint app_plan_cards_week_check check (
    week is null
    or (span = 'week' and extract(isodow from week) = 1)
    or (span = 'quarter' and week = date_trunc('quarter', week)::date)
    or span = 'day'
  );
create index app_plan_cards_span_idx on public.app_plan_cards (span, week, position);

grant insert (span, priority) on public.app_plan_cards to authenticated;
grant update (priority) on public.app_plan_cards to authenticated;

create policy "days are private" on public.app_plan_cards
  as restrictive for all to authenticated
  using (span <> 'day' or created_by = (select auth.uid()))
  with check (span <> 'day' or created_by = (select auth.uid()));

-- What a quarter or a week is called.
create table public.app_plan_names (
  span text not null check (span in ('quarter', 'week')),
  starts date not null,
  name text not null check (length(btrim(name)) between 1 and 80),
  primary key (span, starts)
);
alter table public.app_plan_names enable row level security;
revoke all on public.app_plan_names from public, anon, authenticated;
grant select, insert, update, delete on public.app_plan_names to authenticated;
create policy "plan names read" on public.app_plan_names
  for select to authenticated using ((select private.can_see('planning')));
create policy "plan names add" on public.app_plan_names
  for insert to authenticated with check ((select private.can_change('planning')));
create policy "plan names change" on public.app_plan_names
  for update to authenticated
  using ((select private.can_change('planning')))
  with check ((select private.can_change('planning')));
create policy "plan names delete" on public.app_plan_names
  for delete to authenticated using ((select private.can_change('planning')));
