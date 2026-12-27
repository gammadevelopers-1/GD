-- Made up prospects for trying the Sales module. Local only, never run it on the live database.
-- Needs the two demo accounts from scripts/portal-dev.mjs.

do $$
declare
  ghulam uuid := 'd0f00000-0000-4000-8000-000000000001';
  arslan uuid := 'd0f00000-0000-4000-8000-000000000002';
  profiles uuid[];
  campaigns uuid[];
  today date;
  first_names text[] := array['Sara','Omar','Lena','James','Fatima','Noah','Aisha','Daniel','Priya','Hassan','Emma','Yusuf','Clara','Adam','Mariam','Lucas','Zara','Henry','Nadia','Oliver'];
  last_names text[] := array['Malik','Haddad','Fischer','Carter','Rahman','Bennett','Siddiqui','Moreau','Nair','Qureshi'];
  companies text[] := array['Northwind Clinics','Bright Dental','Harbor Logistics','Cedar Realty','Summit Legal','Oakline Interiors','BlueRiver Foods','Pixel Academy','Atlas Rentals','Greenfield Farms','Nova Fitness','Copper Kitchen'];
  titles text[] := array['Founder','Co-founder and CEO','Owner','Managing Director','Head of Operations'];
  kinds text[] := array['founder','founder','owner','other','other'];
  stages text[] := array['sourced','sourced','sourced','request_sent','request_sent','connected','connected','messaged','messaged','messaged','replied','replied','lost','nurture'];
  id uuid;
  call uuid;
  n integer;
  stage text;
  slot timestamptz;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', ghulam, 'role', 'authenticated')::text, false);
  perform public.app_sales_set_access(arslan, true, true, false);
  update public.app_sales_settings set host_id = ghulam;
  today := private.sales_today();

  perform public.app_sales_save_profile(null, p) from jsonb_array_elements('[
    {"name":"Profile 1, UAE","region":"UAE","industry":"Healthcare","offer":"Booking and follow-up automation"},
    {"name":"Profile 2, UK","region":"UK","industry":"Real estate","offer":"Lead qualification agent"},
    {"name":"Profile 3, USA","region":"USA","industry":"Logistics","offer":"Operations dashboard"},
    {"name":"Profile 4, KSA","region":"Saudi Arabia","industry":"Retail","offer":"WhatsApp support agent"}
  ]'::jsonb) p;
  select array_agg(x.id order by x.name) into profiles from public.app_sales_profiles x;
  perform public.app_sales_save_campaign(null, jsonb_build_object('name', 'Clinics, December', 'profileId', profiles[1]));
  perform public.app_sales_save_campaign(null, jsonb_build_object('name', 'Estate agents, London', 'profileId', profiles[2]));
  select array_agg(x.id order by x.name) into campaigns from public.app_sales_campaigns x;

  perform set_config('request.jwt.claims', json_build_object('sub', arslan, 'role', 'authenticated')::text, false);

  for n in 1..60 loop
    stage := stages[1 + n % array_length(stages, 1)];
    id := public.app_sales_save_person(null, jsonb_build_object(
      'fullName', first_names[1 + n % 20] || ' ' || last_names[1 + (n * 7) % 10],
      'linkedinUrl', 'https://www.linkedin.com/in/demo-prospect-' || n,
      'company', companies[1 + (n * 5) % 12], 'jobTitle', titles[1 + n % 5], 'roleKind', kinds[1 + n % 5],
      'profileId', profiles[1 + n % 4], 'campaignId', campaigns[1 + n % 2],
      'background', 'Runs a team of ' || (5 + n) || '. Found through LinkedIn search.'
    ));
    if stage <> 'sourced' then
      perform public.app_sales_move(id, 'request_sent', jsonb_build_object('date', today - 14));
    end if;
    if stage in ('connected', 'messaged', 'replied', 'lost', 'nurture') then
      perform public.app_sales_move(id, 'connected', jsonb_build_object('date', today - 11));
    end if;
    if stage in ('messaged', 'replied', 'lost', 'nurture') then
      perform public.app_sales_log_message(id, 'sent', 'Hi, I saw what you are building. Can I ask how you handle bookings today?', today - (n % 5));
    end if;
    if stage in ('replied', 'lost', 'nurture') then
      perform public.app_sales_log_message(id, 'received', 'Interesting, we do it all by hand right now. Tell me more.', today - (n % 3));
    end if;
    if stage = 'lost' then
      perform public.app_sales_move(id, 'lost', '{"reason":"Went with a local agency"}');
    elsif stage = 'nurture' then
      perform public.app_sales_move(id, 'nurture', jsonb_build_object('date', today + 20 + n));
    end if;
    if n % 3 = 0 then perform public.app_sales_set_temperature(id, 'warm'); end if;
  end loop;

  for n in 1..8 loop
    slot := (today + case when n <= 3 then n - 1 else 7 + n end)::timestamp at time zone 'Asia/Karachi' + make_interval(hours => 19, mins => 30 * (n % 3));
    if slot <= now() then slot := slot + interval '7 days'; end if;
    call := (public.app_sales_book(null, jsonb_build_object(
      'fullName', (array['Sara Malik','Omar Haddad','James Carter','Priya Nair','Clara Moreau','Henry Bennett','Adam Fischer','Lucas Rahman'])[n],
      'linkedinUrl', 'https://www.linkedin.com/in/demo-call-' || n,
      'company', companies[n], 'roleKind', case when n % 2 = 0 then 'owner' else 'founder' end, 'jobTitle', '',
      'timezone', (array['Asia/Dubai','Asia/Riyadh','Europe/London','Asia/Dubai','Europe/Paris','America/New_York','Europe/Berlin','Asia/Dubai'])[n],
      'background', 'Started the company in ' || (2014 + n) || '. Two branches and a small front desk team.',
      'reason', 'They lose bookings because nobody answers messages after 6 PM.',
      'replySummary', 'Yes, this is a real problem for us. Can we talk this week?',
      'offered', 'A free look at their booking flow and a short plan.',
      'profileId', profiles[1 + n % 4], 'campaignId', campaigns[1 + n % 2]
    ), slot, slot + interval '30 minutes', '[]', '{}', 'GD x ' || companies[n]) ->> 'id')::uuid;

    if n = 7 then
      update public.app_sales_meetings m
      set starts_at = slot - interval '15 days', ends_at = slot - interval '15 days' + interval '30 minutes'
      where m.id = call;
    elsif n = 8 then
      update public.app_sales_meetings m
      set starts_at = slot - interval '22 days', ends_at = slot - interval '22 days' + interval '30 minutes'
      where m.id = call;
      perform public.app_sales_no_show(call);
    elsif n > 3 then
      update public.app_sales_meetings m
      set starts_at = slot - make_interval(days => 12 + n), ends_at = slot - make_interval(days => 12 + n) + interval '30 minutes'
      where m.id = call;
      select m.person_id into id from public.app_sales_meetings m where m.id = call;
      perform set_config('request.jwt.claims', json_build_object('sub', ghulam, 'role', 'authenticated')::text, false);
      perform public.app_sales_save_step(null, id, call, 'Send the proposal', 'ours', ghulam, today - 6 + n);
      perform public.app_sales_save_step(null, id, call, 'Share their booking numbers', 'theirs', null, today + 2);
      perform public.app_sales_save_result(call, jsonb_build_object(
        'kind', (array['client','partnership','client'])[n - 3], 'temperature', (array['hot','warm','hot'])[n - 3],
        'discussed', '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Good call. They want to start with one branch and see results in a month."}]}]}'::jsonb,
        'needs', 'A booking page with online payment', 'asked', '[]'::jsonb, 'videoUrl', 'https://watch.kutshot.com/demo'
      ));
      perform public.app_sales_add_file(id, '{"direction":"received","name":"Their current process","url":"https://example.com/process"}');
      if n > 4 then perform public.app_sales_move(id, 'proposal_sent', '{"proposalUrl":"https://example.com/proposal"}'); end if;
      if n > 5 then perform public.app_sales_move(id, 'won', '{"service":"Booking agent","value":"4500","currency":"USD"}'); end if;
      perform set_config('request.jwt.claims', json_build_object('sub', arslan, 'role', 'authenticated')::text, false);
    end if;
  end loop;

  update public.app_sales_events e
  set title = 'Call booked for ' || private.sales_day(m.starts_at) || ', context added'
  from public.app_sales_meetings m
  where m.id = e.meeting_id and e.title like 'Call booked for %';

  update public.app_sales_people p
  set created_at = now() - make_interval(days => (abs(hashtext(p.linkedin_key)) % 60));
  perform set_config('request.jwt.claims', '', false);
end $$;
