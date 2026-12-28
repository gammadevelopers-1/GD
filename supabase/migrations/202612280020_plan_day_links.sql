-- A card of the week that is put on a day leaves the list next to the days.
-- The week card itself stays, the whole team sees it on the Weeks board.

alter table public.app_plan_cards
  add column from_card uuid references public.app_plan_cards (id) on delete set null,
  add constraint app_plan_cards_from_day check (from_card is null or span = 'day');

-- Day cards made before this, by the same title in the same week.
update public.app_plan_cards d
set from_card = pick.week_id
from (
  select distinct on (w.id, day.created_by) w.id as week_id, day.id as day_id
  from public.app_plan_cards w
  join public.app_plan_cards day
    on day.span = 'day'
    and day.title = w.title
    and date_trunc('week', day.week)::date = w.week
  where w.span = 'week'
  order by w.id, day.created_by, day.created_at
) pick
where d.id = pick.day_id;

-- Once per person.
create unique index app_plan_cards_from_idx
  on public.app_plan_cards (from_card, created_by) where from_card is not null;

grant insert (from_card) on public.app_plan_cards to authenticated;
