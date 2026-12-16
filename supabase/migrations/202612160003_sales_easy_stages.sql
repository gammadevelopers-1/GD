-- Sales: moving a lead to another stage never asks for anything.
-- Dates default to today, every detail is optional.

create or replace function private.sales_move(target uuid, to_stage text, fields jsonb)
returns void
language plpgsql
set search_path = ''
as $$
declare
  p public.app_sales_people;
  today date := private.sales_today();
  given date := nullif(fields ->> 'date', '')::date;
begin
  select * into p from public.app_sales_people x where x.id = target and x.archived_at is null for update;
  if p.id is null then
    raise exception 'This person is no longer here.' using errcode = 'P0001';
  end if;
  if private.sales_rank(to_stage) = 0 and to_stage not in ('lost', 'nurture') then
    raise exception 'That stage does not exist.' using errcode = 'P0001';
  end if;
  if to_stage <> 'nurture' and given > today then
    raise exception 'Pick today or an earlier date.' using errcode = 'P0001';
  end if;

  if to_stage <> 'meeting_booked' and private.sales_rank(to_stage) < 7 and private.sales_upcoming(target) then
    raise exception 'A call is booked. Cancel it first.' using errcode = 'P0001';
  end if;

  if to_stage = 'request_sent' then
    p.request_sent_on := coalesce(given, p.request_sent_on, today);

  elsif to_stage = 'connected' then
    p.connected_on := coalesce(given, p.connected_on, today);

  elsif to_stage = 'messaged' then
    p.message_number := least(50, greatest(1, coalesce(nullif(fields ->> 'messageNumber', '')::integer, p.message_number)));
    p.last_message_on := coalesce(given, p.last_message_on, today);
    p.next_message_on := private.sales_next_message(p.last_message_on, p.message_number);

  elsif to_stage = 'replied' then
    p.reply_summary := left(coalesce(nullif(btrim(fields ->> 'replySummary'), ''), p.reply_summary, ''), 8000);
    p.replied_on := coalesce(p.replied_on, today);

  elsif to_stage = 'meeting_booked' then
    if not private.sales_upcoming(target) then
      raise exception 'Book the call on the calendar. The lead moves here by itself.' using errcode = 'P0001';
    end if;

  elsif to_stage in ('meeting_done', 'proposal_sent', 'won') then
    if to_stage = 'proposal_sent' then
      p.proposal_url := coalesce(nullif(btrim(fields ->> 'proposalUrl'), ''), p.proposal_url);
      p.proposal_sent_on := coalesce(p.proposal_sent_on, today);
    elsif to_stage = 'won' then
      p.won_service := coalesce(nullif(btrim(fields ->> 'service'), ''), p.won_service);
      p.won_value := coalesce(nullif(fields ->> 'value', '')::numeric, p.won_value);
      p.won_currency := coalesce(nullif(fields ->> 'currency', ''), p.won_currency, 'USD');
      p.won_on := coalesce(given, p.won_on, today);
    end if;

  elsif to_stage = 'lost' then
    p.lost_reason := left(nullif(btrim(fields ->> 'reason'), ''), 1000);
    p.lost_on := today;

  elsif to_stage = 'nurture' then
    p.revisit_on := given;
    if given <= today then raise exception 'Pick a revisit date after today.' using errcode = 'P0001'; end if;
  end if;

  update public.app_sales_people x
  set stage = to_stage,
      furthest = case
        when private.sales_rank(to_stage) between 1 and private.sales_rank(p.stage) - 1 then private.sales_rank(to_stage)
        else x.furthest end,
      request_sent_on = p.request_sent_on, connected_on = p.connected_on,
      message_number = p.message_number, last_message_on = p.last_message_on,
      next_message_on = p.next_message_on, reply_summary = p.reply_summary,
      replied_on = p.replied_on, proposal_url = p.proposal_url, proposal_sent_on = p.proposal_sent_on,
      won_service = p.won_service, won_value = p.won_value, won_currency = p.won_currency, won_on = p.won_on,
      lost_reason = p.lost_reason, lost_on = p.lost_on, revisit_on = p.revisit_on
  where x.id = target;

  if p.stage <> to_stage then
    perform private.sales_log(target, 'stage',
      'Moved from ' || private.sales_stage_label(p.stage) || ' to ' || private.sales_stage_label(to_stage),
      case to_stage
        when 'lost' then p.lost_reason
        when 'nurture' then 'Revisit on ' || to_char(p.revisit_on, 'DD Mon YYYY')
        when 'proposal_sent' then p.proposal_url
        when 'won' then p.won_service || ', ' || p.won_currency || ' ' || to_char(p.won_value, 'FM999,999,999,990')
      end);
  end if;
end;
$$;
