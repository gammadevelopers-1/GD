-- Sales bell: meeting news reaches the whole sales team, nobody is told about
-- their own click, and the reminder texts match the after-meeting flow.

create or replace function private.sales_team()
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(p.id), array[]::uuid[])
  from public.app_profiles p
  where p.is_active and p.archived_at is null and (p.role = 'owner' or p.sales_access);
$$;

create or replace function private.sales_tell(recipients uuid[], event_kind text, title text, body text, href text)
returns void
language sql
set search_path = ''
as $$
  select private.deliver_notification(
    array(
      select distinct r
      from unnest(case when event_kind = 'sales_meeting' then private.sales_team() else recipients end) r
      where private.in_sales(r) and r is distinct from (select auth.uid())
    ),
    event_kind, left(title, 160), body, href
  );
$$;

create or replace function public.app_sales_reminders()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.app_sales_settings;
  today date;
  m public.app_sales_meetings;
  soon jsonb := '[]'::jsonb;
  notes jsonb := '[]'::jsonb;
  digest jsonb := '[]'::jsonb;
  who record;
  name text;
begin
  perform pg_advisory_xact_lock(hashtext('app_sales_reminders'));
  perform private.sales_wake();
  update public.app_sales_settings set jobs_ran_at = now() where id returning * into s;
  today := private.sales_today();

  for m in
    update public.app_sales_meetings x set reminded_at = now()
    where x.status = 'booked' and x.reminded_at is null
      and x.starts_at > now() and x.starts_at <= now() + make_interval(mins => s.remind_minutes)
      and x.starts_at - x.scheduled_at > make_interval(mins => s.remind_minutes)
    returning x.*
  loop
    select p.full_name into name from public.app_sales_people p where p.id = m.person_id;
    perform private.sales_tell(array[m.host_id, m.booked_by], 'sales_meeting_soon',
      'Meeting with ' || name || ' at ' || to_char(m.starts_at at time zone s.timezone, 'FMHH12:MI AM'),
      'Read the context before you join.', '/sales/meetings/' || m.id);
    soon := soon || jsonb_build_array(private.sales_meeting_json(m) || jsonb_build_object('hostId', m.host_id));
  end loop;

  for m in
    update public.app_sales_meetings x set notes_reminded_at = now()
    where x.status = 'booked' and x.ends_at <= now() - interval '15 minutes'
      and (x.notes_reminded_at is null or x.notes_reminded_at <= now() - interval '24 hours')
    returning x.*
  loop
    select p.full_name into name from public.app_sales_people p where p.id = m.person_id;
    perform private.sales_tell(array[m.host_id, m.booked_by], 'sales_notes_due', 'Was the meeting with ' || name || ' held?',
      'Mark it done or no show.', '/sales/meetings/' || m.id);
    notes := notes || jsonb_build_array(private.sales_meeting_json(m) || jsonb_build_object('hostId', m.host_id));
  end loop;

  if s.digest_on is distinct from today and to_char(now() at time zone s.timezone, 'HH24:MI') >= s.digest_time then
    update public.app_sales_settings set digest_on = today where id;

    -- Due today goes to the step owner. Overdue, or promised by them, goes to the lead owner and the host too.
    for who in
      with due as (
        select st.*, p.owner_id as lead_owner, st.due_on < today as late
        from public.app_sales_steps st
        join public.app_sales_people p on p.id = st.person_id and p.archived_at is null
        where st.done_at is null and st.archived_at is null and st.due_on <= today
      ), told as (
        select d.id, r as profile_id, d.late, d.due_on
        from due d
        cross join lateral unnest(
          case when d.late or d.side = 'theirs' or d.owner_id is null
            then array[d.owner_id, d.lead_owner, s.host_id]
            else array[d.owner_id] end
        ) r
        where r is not null
        group by d.id, r, d.late, d.due_on
      ), messages as (
        select p.owner_id as profile_id, count(*) as total
        from public.app_sales_people p
        where p.archived_at is null and p.next_message_on <= today
        group by p.owner_id
      )
      select pr.id, coalesce(pr.display_name, pr.full_name) as name, coalesce(pr.email, u.email) as email,
        (select coalesce(jsonb_agg(private.sales_step_json(st) || jsonb_build_object('late', t.late) order by t.due_on), '[]'::jsonb)
          from told t join public.app_sales_steps st on st.id = t.id where t.profile_id = pr.id) as steps,
        (select count(*) from told t where t.profile_id = pr.id and t.late) as late,
        coalesce((select g.total from messages g where g.profile_id = pr.id), 0) as messages
      from public.app_profiles pr
      join auth.users u on u.id = pr.id
      where private.in_sales(pr.id)
        and (exists (select 1 from told t where t.profile_id = pr.id) or exists (select 1 from messages g where g.profile_id = pr.id))
    loop
      perform private.sales_tell(array[who.id], 'sales_follow_up',
        concat_ws(', ',
          case when jsonb_array_length(who.steps) > 0 then jsonb_array_length(who.steps) || ' action items to do' end,
          case when who.late > 0 then who.late || ' overdue' end,
          case when who.messages > 0 then who.messages || ' messages to send' end),
        null, '/sales');
      digest := digest || jsonb_build_array(jsonb_build_object(
        'name', who.name, 'email', who.email, 'steps', who.steps, 'late', who.late, 'messages', who.messages));
    end loop;
  end if;

  return jsonb_build_object('soon', soon, 'notes', notes, 'digest', digest, 'timezone', s.timezone);
end;
$$;

revoke all on function private.sales_team() from public;
