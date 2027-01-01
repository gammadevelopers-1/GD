-- Candidate email threads in the dashboard (Ghulam, 1 Jan 2027: "I want
-- those email threads to be here as well"). The careers mailbox (a Google
-- Workspace mailbox) is connected once; every email with an applicant,
-- sent or received, is copied here and shown on their page, and emails sent
-- from the dashboard go out through the same mailbox, so Gmail keeps the
-- whole thread too.

-- The one connected mailbox. Its token is sealed by the app; only the
-- server reads it.
create table if not exists private.hiring_mailbox (
  id boolean primary key default true check (id),
  account_email text not null,
  ciphertext text not null,
  nonce text not null,
  auth_tag text not null,
  key_version integer not null,
  history_id text,
  connected_by uuid,
  connected_at timestamptz not null default now(),
  last_synced_at timestamptz,
  last_error text
);
revoke all on private.hiring_mailbox from public, anon, authenticated;

create table if not exists public.app_hiring_mail (
  id uuid primary key default gen_random_uuid(),
  gmail_id text not null unique,
  thread_id text not null,
  -- The applicant's address this email belongs with (lower case).
  candidate_email text not null check (length(candidate_email) <= 254),
  direction text not null check (direction in ('in', 'out')),
  from_name text not null default '' check (length(from_name) <= 200),
  from_email text not null default '' check (length(from_email) <= 254),
  to_emails text[] not null default '{}',
  cc_emails text[] not null default '{}',
  subject text not null default '' check (length(subject) <= 500),
  body text not null default '' check (length(body) <= 50000),
  snippet text not null default '' check (length(snippet) <= 300),
  message_id text not null default '' check (length(message_id) <= 500),
  refs text not null default '' check (length(refs) <= 2000),
  attachments jsonb not null default '[]'::jsonb check (jsonb_typeof(attachments) = 'array'),
  sent_at timestamptz not null,
  -- Who pressed Send in the dashboard, when it was sent from here.
  sent_by uuid,
  sent_by_name text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists app_hiring_mail_candidate_idx
  on public.app_hiring_mail (candidate_email, sent_at);
create index if not exists app_hiring_mail_thread_idx
  on public.app_hiring_mail (thread_id);

-- An email is seen by whoever can see an application from that address.
create or replace function private.hiring_mail_visible(address text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.app_hiring_applications a
    where lower(a.email) = address
      and (
        private.can_see('hiring')
        or private.hiring_access_level(a.campaign_id) is not null
      )
  );
$$;
revoke all on function private.hiring_mail_visible(text) from public, anon;
grant execute on function private.hiring_mail_visible(text) to authenticated;

alter table public.app_hiring_mail enable row level security;
drop policy if exists "Hiring reads candidate mail" on public.app_hiring_mail;
create policy "Hiring reads candidate mail" on public.app_hiring_mail
  for select to authenticated
  using (private.hiring_mail_visible(candidate_email));
revoke all on public.app_hiring_mail from public, anon, authenticated;
grant select on public.app_hiring_mail to authenticated;

-- May the signed-in person write to candidates? The Hiring tab, or an
-- Interviewer on any campaign that address applied to.
create or replace function public.app_hiring_may_email(address text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.can_change('hiring') or exists (
    select 1 from public.app_hiring_applications a
    where lower(a.email) = lower(address)
      and private.hiring_access_level(a.campaign_id) = 'write'
  );
$$;

-- Is the mailbox connected? For anyone on hiring.
create or replace function public.app_hiring_mailbox_status()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when not (
      private.can_see('hiring')
      or exists (
        select 1 from public.app_hiring_access x
        where x.profile_id = auth.uid() or x.client_user_id = auth.uid()
      )
    ) then null
    else (
      select jsonb_build_object(
        'email', m.account_email, 'syncedAt', m.last_synced_at,
        'problem', m.last_error, 'canManage', private.can_change('hiring'))
      from private.hiring_mailbox m
    )
  end;
$$;


-- The latest email with each applicant of a campaign, for the list. Runs as
-- the person asking, so the row rules decide what they see.
create or replace function public.app_hiring_mail_latest(campaign uuid)
returns table (candidate_email text, direction text, sent_at timestamptz)
language sql
stable
set search_path = ''
as $$
  select distinct on (m.candidate_email) m.candidate_email, m.direction, m.sent_at
  from public.app_hiring_mail m
  where m.candidate_email in (
    select lower(a.email) from public.app_hiring_applications a
    where a.campaign_id = campaign)
  order by m.candidate_email, m.sent_at desc;
$$;
revoke all on function public.app_hiring_mail_latest(uuid) from public, anon;
grant execute on function public.app_hiring_mail_latest(uuid) to authenticated;

-- The server's side.

create or replace function public.app_hiring_mailbox_save(payload jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into private.hiring_mailbox (
    id, account_email, ciphertext, nonce, auth_tag, key_version,
    history_id, connected_by, connected_at, last_synced_at, last_error
  ) values (
    true, payload ->> 'email', payload ->> 'ciphertext', payload ->> 'nonce',
    payload ->> 'authTag', (payload ->> 'keyVersion')::integer,
    null, (payload ->> 'connectedBy')::uuid, now(), null, null
  )
  on conflict (id) do update set
    account_email = excluded.account_email,
    ciphertext = excluded.ciphertext,
    nonce = excluded.nonce,
    auth_tag = excluded.auth_tag,
    key_version = excluded.key_version,
    history_id = null,
    connected_by = excluded.connected_by,
    connected_at = now(),
    last_synced_at = null,
    last_error = null;
$$;

create or replace function public.app_hiring_mailbox_secret()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'email', m.account_email, 'ciphertext', m.ciphertext, 'nonce', m.nonce,
    'authTag', m.auth_tag, 'keyVersion', m.key_version,
    'historyId', m.history_id, 'lastSyncedAt', m.last_synced_at
  ) from private.hiring_mailbox m;
$$;

create or replace function public.app_hiring_mailbox_clear()
returns void
language sql
security definer
set search_path = ''
as $$ delete from private.hiring_mailbox where id; $$;

create or replace function public.app_hiring_mailbox_state(
  history text,
  problem text
)
returns void
language sql
security definer
set search_path = ''
as $$
  update private.hiring_mailbox set
    history_id = coalesce(history, history_id),
    last_synced_at = case when problem is null then now() else last_synced_at end,
    last_error = left(problem, 500)
  where id;
$$;

-- Who to keep mail for: every applicant address, and threads already kept.
create or replace function public.app_hiring_mail_targets()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'emails', coalesce((
      select jsonb_agg(distinct lower(a.email))
      from public.app_hiring_applications a), '[]'::jsonb),
    'threads', coalesce((
      select jsonb_object_agg(t.thread_id, t.candidate_email)
      from (
        select distinct on (thread_id) thread_id, candidate_email
        from public.app_hiring_mail order by thread_id, sent_at
      ) t), '{}'::jsonb)
  );
$$;

-- Keeps emails (once each), and alerts Ghulam about new replies.
create or replace function public.app_hiring_mail_store(rows jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  added integer;
begin
  with incoming as (
    select * from jsonb_to_recordset(rows) as r(
      gmail_id text, thread_id text, candidate_email text, direction text,
      from_name text, from_email text, to_emails text[], cc_emails text[],
      subject text, body text, snippet text, message_id text, refs text,
      attachments jsonb, sent_at timestamptz, sent_by uuid, sent_by_name text,
      alert boolean
    )
  ),
  kept as (
    insert into public.app_hiring_mail (
      gmail_id, thread_id, candidate_email, direction, from_name, from_email,
      to_emails, cc_emails, subject, body, snippet, message_id, refs,
      attachments, sent_at, sent_by, sent_by_name
    )
    select gmail_id, thread_id, lower(candidate_email), direction,
      left(coalesce(from_name, ''), 200), left(coalesce(from_email, ''), 254),
      coalesce(to_emails, '{}'), coalesce(cc_emails, '{}'),
      left(coalesce(subject, ''), 500), left(coalesce(body, ''), 50000),
      left(coalesce(snippet, ''), 300), left(coalesce(message_id, ''), 500),
      left(coalesce(refs, ''), 2000), coalesce(attachments, '[]'::jsonb),
      sent_at, sent_by, coalesce(sent_by_name, '')
    from incoming
    on conflict (gmail_id) do update set
      sent_by = coalesce(public.app_hiring_mail.sent_by, excluded.sent_by),
      sent_by_name = case when public.app_hiring_mail.sent_by_name = ''
        then excluded.sent_by_name else public.app_hiring_mail.sent_by_name end
    returning gmail_id, (xmax = 0) as fresh
  ),
  alerts as (
    insert into public.app_notifications (profile_id, kind, title, body, href)
    select w.profile_id, 'hiring_mail',
      'Email from ' || coalesce(nullif(i.from_name, ''), i.from_email),
      left(coalesce(nullif(i.subject, ''), i.snippet), 200),
      coalesce(
        (select '/hiring/' || a.campaign_id from public.app_hiring_applications a
         where lower(a.email) = lower(i.candidate_email)
         order by a.created_at desc limit 1),
        '/hiring')
    from incoming i
    join kept k on k.gmail_id = i.gmail_id and k.fresh
    cross join private.hiring_watchers w
    join public.app_profiles p on p.id = w.profile_id
    where i.direction = 'in' and coalesce(i.alert, false)
      and p.is_active and p.archived_at is null
    returning 1
  )
  select count(*) filter (where fresh) into added from kept;
  return added;
end;
$$;

-- Replying in the same thread: the latest email with this address.
create or replace function public.app_hiring_mail_last(address text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'threadId', m.thread_id, 'subject', m.subject,
    'messageId', m.message_id, 'refs', m.refs)
  from public.app_hiring_mail m
  where m.candidate_email = lower(address)
  order by m.sent_at desc limit 1;
$$;

revoke all on function
  public.app_hiring_mailbox_save(jsonb),
  public.app_hiring_mailbox_secret(),
  public.app_hiring_mailbox_clear(),
  public.app_hiring_mailbox_state(text, text),
  public.app_hiring_mail_targets(),
  public.app_hiring_mail_store(jsonb),
  public.app_hiring_mail_last(text)
from public, anon, authenticated;
grant execute on function
  public.app_hiring_mailbox_save(jsonb),
  public.app_hiring_mailbox_secret(),
  public.app_hiring_mailbox_clear(),
  public.app_hiring_mailbox_state(text, text),
  public.app_hiring_mail_targets(),
  public.app_hiring_mail_store(jsonb),
  public.app_hiring_mail_last(text)
to service_role;

revoke all on function
  public.app_hiring_may_email(text),
  public.app_hiring_mailbox_status()
from public, anon;
grant execute on function
  public.app_hiring_may_email(text),
  public.app_hiring_mailbox_status()
to authenticated;

alter table public.app_notifications drop constraint app_notifications_kind_known;
alter table public.app_notifications add constraint app_notifications_kind_known
  check (kind in (
    'env_access', 'project_member', 'project_lead', 'week_planned',
    'task_assigned', 'session_revoked', 'sales_meeting', 'sales_meeting_soon',
    'sales_notes_due', 'sales_step', 'sales_follow_up', 'task_chat',
    'task_people', 'team_chat', 'channel_chat', 'channel_people',
    'announcement', 'contract', 'client_meeting', 'client_file',
    'client_payment', 'performance', 'hiring_application', 'hiring_booking',
    'hiring_mail'
  ));

-- New mail is fetched every minute, through the same address and secret as
-- the booking reminders.
select cron.unschedule('hiring-mail')
where exists (select 1 from cron.job where jobname = 'hiring-mail');
select cron.schedule('hiring-mail', '* * * * *', $cron$
  select net.http_post(
    url := (
      select replace(decrypted_secret, '/api/booking/reminders', '/api/hiring/mail/sync')
      from vault.decrypted_secrets where name = 'booking_reminder_url'
    ),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-notification-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'booking_reminder_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
$cron$);
