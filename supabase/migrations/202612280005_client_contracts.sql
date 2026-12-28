-- Contracts with a client (28 Dec 2026).
-- V1 is the first one the client gets. Changes to it are V1 R1, V1 R2 and so on.
-- Once a version is approved, the next change is V2.
-- What was sent is never changed or deleted, so there is a record of every round.

create table public.app_contracts (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.app_work_projects (id) on delete cascade,
  title text not null check (length(btrim(title)) between 1 and 160),
  created_by uuid references public.app_profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index app_contracts_project_idx on public.app_contracts (project_id, created_at);

create table public.app_contract_revisions (
  id uuid primary key default gen_random_uuid(),
  contract_id uuid not null references public.app_contracts (id) on delete cascade,
  version integer not null check (version > 0),
  -- 0 is the version itself, 1 is its R1.
  round integer not null check (round >= 0),
  doc jsonb not null default '{"type":"doc","content":[]}'::jsonb,
  -- draft: only the team sees it. replaced: a newer one went out before an answer came.
  status text not null default 'draft' check (status in ('draft', 'sent', 'changes', 'approved', 'replaced')),
  -- Who asked for the changes in it, and what they asked for.
  came_from text not null default 'team' check (came_from in ('team', 'client')),
  reason text not null default '' check (length(reason) <= 4000),
  created_by_name text not null default '',
  created_at timestamptz not null default now(),
  saved_at timestamptz not null default clock_timestamp(),
  sent_by_name text,
  sent_at timestamptz,
  answered_by uuid references auth.users (id) on delete set null,
  answered_by_name text,
  answered_by_email text,
  answered_at timestamptz,
  answer_note text not null default '' check (length(answer_note) <= 4000),
  -- Address, browser, screen and time zone the approval came from.
  answer_device jsonb,
  -- A fingerprint of the exact text that was sent.
  doc_hash text,
  sign_state text not null default 'none' check (
    sign_state in ('none', 'sending', 'sent', 'signed', 'declined', 'expired', 'cancelled', 'failed')
  ),
  sign_document_id text unique,
  sign_changed_at timestamptz,
  sign_checked_at timestamptz,
  sign_problem text,
  signed_path text,
  unique (contract_id, version, round)
);
create unique index app_contract_one_draft_idx on public.app_contract_revisions (contract_id)
  where status = 'draft';
create unique index app_contract_one_open_idx on public.app_contract_revisions (contract_id)
  where status = 'sent';
create index app_contract_revisions_answered_idx on public.app_contract_revisions (answered_by);

create table public.app_contract_events (
  id bigint generated always as identity primary key,
  contract_id uuid not null references public.app_contracts (id) on delete cascade,
  revision_id uuid references public.app_contract_revisions (id) on delete cascade,
  kind text not null check (kind in (
    'sent', 'opened', 'changes', 'approved',
    'sign_sent', 'signed', 'declined', 'expired', 'cancelled', 'failed'
  )),
  side text not null check (side in ('team', 'client', 'system')),
  actor_name text not null default '',
  note text not null default '',
  at timestamptz not null default clock_timestamp()
);
create index app_contract_events_contract_idx on public.app_contract_events (contract_id, at);
create index app_contract_events_revision_idx on public.app_contract_events (revision_id);

alter table public.app_contracts enable row level security;
alter table public.app_contract_revisions enable row level security;
alter table public.app_contract_events enable row level security;
revoke all on public.app_contracts, public.app_contract_revisions, public.app_contract_events
  from public, anon, authenticated;

-- What was sent stays as it was, whoever asks.
create function private.app_contract_sent_stays()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if old.status <> 'draft' then
      raise exception 'A contract the client has seen cannot be deleted.' using errcode = 'P0001';
    end if;
    return old;
  end if;
  if old.status <> 'draft' and (
    new.status = 'draft'
    or new.doc is distinct from old.doc
    or new.version <> old.version or new.round <> old.round
    or new.contract_id <> old.contract_id
    or new.sent_at is distinct from old.sent_at
    or new.doc_hash is distinct from old.doc_hash
    or (old.answered_at is not null and (
      new.answered_at is distinct from old.answered_at
      or new.answer_note is distinct from old.answer_note
      or new.answer_device is distinct from old.answer_device
      or new.answered_by_email is distinct from old.answered_by_email
    ))
  ) then
    raise exception 'A contract the client has seen cannot be changed.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger app_contract_sent_stays
  before update or delete on public.app_contract_revisions
  for each row execute function private.app_contract_sent_stays();

create function private.contract_label(version integer, round integer)
returns text
language sql
immutable
set search_path = ''
as $$
  select 'V' || version || case when round > 0 then ' R' || round else '' end
$$;

create function private.sees_contract(contract uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.app_contracts c
    where c.id = contract and (
      private.runs_project(c.project_id)
      or (
        private.is_work_client(c.project_id)
        and exists (
          select 1 from public.app_contract_revisions r
          where r.contract_id = c.id and r.status <> 'draft'
        )
      )
    )
  )
$$;

-- The team side ---------------------------------------------------------------------

create function public.app_contract_add(home uuid, new_title text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  made uuid;
begin
  if not coalesce(private.runs_project(home), false) then
    raise exception 'Only the project''s manager can write a contract.' using errcode = '42501';
  end if;
  if length(btrim(coalesce(new_title, ''))) not between 1 and 160 then
    raise exception 'Give the contract a name.' using errcode = 'P0001';
  end if;
  insert into public.app_contracts (project_id, title, created_by)
  values (home, btrim(new_title), auth.uid()) returning id into made;
  insert into public.app_contract_revisions (contract_id, version, round, created_by_name)
  values (made, 1, 0, coalesce(private.actor_name(), ''));
  return made;
end;
$$;

create function public.app_contract_rename(target uuid, new_title text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if length(btrim(coalesce(new_title, ''))) not between 1 and 160 then
    raise exception 'Give the contract a name.' using errcode = 'P0001';
  end if;
  update public.app_contracts c set title = btrim(new_title)
  where c.id = target and private.runs_project(c.project_id);
  if not found then
    raise exception 'That contract was not found.' using errcode = 'P0001';
  end if;
end;
$$;

-- Starts the next round, or gives back the draft that is already open.
create function public.app_contract_revise(target uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  last public.app_contract_revisions;
  made uuid;
begin
  perform 1 from public.app_contracts c
  where c.id = target and private.runs_project(c.project_id) for update;
  if not found then
    raise exception 'That contract was not found.' using errcode = 'P0001';
  end if;
  select * into last from public.app_contract_revisions r
  where r.contract_id = target order by r.version desc, r.round desc limit 1;
  if last.status = 'draft' then
    return last.id;
  end if;
  insert into public.app_contract_revisions
    (contract_id, version, round, doc, came_from, reason, created_by_name)
  values (
    target,
    case when last.status = 'approved' then last.version + 1 else last.version end,
    case when last.status = 'approved' then 0 else last.round + 1 end,
    last.doc,
    case when last.status = 'changes' then 'client' else 'team' end,
    case when last.status = 'changes' then last.answer_note else '' end,
    coalesce(private.actor_name(), '')
  )
  returning id into made;
  return made;
end;
$$;

-- Gives back the new save time, or null when someone else saved it in between.
create function public.app_contract_write(
  revision uuid, new_doc jsonb, from_side text, why text, seen timestamptz
)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  draft public.app_contract_revisions;
  done timestamptz;
begin
  select r.* into draft from public.app_contract_revisions r
  join public.app_contracts c on c.id = r.contract_id
  where r.id = revision and private.runs_project(c.project_id) for update of r;
  if draft.id is null or draft.status <> 'draft' then
    raise exception 'This was already sent, so it cannot be changed.' using errcode = 'P0001';
  end if;
  if draft.saved_at is distinct from seen then
    return null;
  end if;
  update public.app_contract_revisions r
  set doc = new_doc, came_from = from_side, reason = btrim(coalesce(why, '')),
      saved_at = clock_timestamp()
  where r.id = revision
  returning r.saved_at into done;
  return done;
end;
$$;

create function public.app_contract_discard(revision uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  home uuid;
begin
  delete from public.app_contract_revisions r
  using public.app_contracts c
  where r.id = revision and r.status = 'draft' and c.id = r.contract_id
    and private.runs_project(c.project_id)
  returning r.contract_id into home;
  if home is null then
    raise exception 'That draft was not found.' using errcode = 'P0001';
  end if;
  delete from public.app_contracts c
  where c.id = home
    and not exists (select 1 from public.app_contract_revisions r where r.contract_id = home);
end;
$$;

create function public.app_contract_send(revision uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  draft public.app_contract_revisions;
  before public.app_contract_revisions;
  book public.app_contracts;
  who text := coalesce(private.actor_name(), '');
  label text;
begin
  select c.* into book from public.app_contracts c
  join public.app_contract_revisions r on r.contract_id = c.id
  where r.id = revision and private.runs_project(c.project_id) for update of c;
  select * into draft from public.app_contract_revisions r where r.id = revision for update;
  if book.id is null or draft.status <> 'draft' then
    raise exception 'That draft was not found.' using errcode = 'P0001';
  end if;
  if cardinality(private.project_clients(book.project_id)) = 0 then
    raise exception 'Invite the client to the project first.' using errcode = 'P0001';
  end if;
  if draft.doc::text !~ '"text": *"[^"]*[^" ]' then
    raise exception 'The contract is empty.' using errcode = 'P0001';
  end if;
  select * into before from public.app_contract_revisions r
  where r.contract_id = book.id and r.id <> revision
  order by r.version desc, r.round desc limit 1;
  if before.doc = draft.doc then
    raise exception 'Nothing has changed since %.', private.contract_label(before.version, before.round)
      using errcode = 'P0001';
  end if;
  label := private.contract_label(draft.version, draft.round);

  update public.app_contract_revisions r set status = 'replaced'
  where r.contract_id = book.id and r.status = 'sent';
  update public.app_contract_revisions r
  set status = 'sent', sent_at = now(), sent_by_name = who,
      doc_hash = encode(sha256(convert_to(r.doc::text, 'UTF8')), 'hex')
  where r.id = revision;
  insert into public.app_contract_events (contract_id, revision_id, kind, side, actor_name, note)
  values (book.id, revision, 'sent', 'team', who, draft.reason);

  -- An older one that was never answered has nothing left to do.
  update public.app_notifications n set read_at = now()
  where n.kind = 'contract' and n.href = private.client_page(book.project_id, '/contract/' || book.id) and n.read_at is null;
  perform private.tell_clients(
    private.project_clients(book.project_id), 'contract',
    case when before.id is null then who || ' sent you a contract'
      else who || ' sent a revision' end,
    book.title || ', ' || label || '. Please read it and answer.', private.client_page(book.project_id, '/contract/' || book.id)
  );
end;
$$;

-- The client side -------------------------------------------------------------------

create function public.app_contract_opened(revision uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.app_contract_events (contract_id, revision_id, kind, side, actor_name)
  select r.contract_id, r.id, 'opened', 'client', coalesce(private.actor_name(), '')
  from public.app_contract_revisions r
  join public.app_contracts c on c.id = r.contract_id
  where r.id = revision and r.status = 'sent' and private.is_work_client(c.project_id)
    and not exists (
      select 1 from public.app_contract_events e
      where e.revision_id = r.id and e.kind = 'opened'
        and e.actor_name = coalesce(private.actor_name(), '')
    )
$$;

create function public.app_contract_answer(revision uuid, approved boolean, note text, device jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  sent public.app_contract_revisions;
  book public.app_contracts;
  who text := coalesce(private.actor_name(), '');
  words text := btrim(coalesce(note, ''));
  label text;
begin
  select c.* into book from public.app_contracts c
  join public.app_contract_revisions r on r.contract_id = c.id
  where r.id = revision and private.is_work_client(c.project_id) for update of c;
  select * into sent from public.app_contract_revisions r where r.id = revision for update;
  if book.id is null or sent.status = 'draft' then
    raise exception 'That contract was not found.' using errcode = 'P0001';
  end if;
  if sent.status <> 'sent' then
    raise exception 'There is a newer one or it was already answered. Open it again.' using errcode = 'P0001';
  end if;
  if approved is null or (not approved and words = '') then
    raise exception 'Write what should change.' using errcode = 'P0001';
  end if;
  if length(words) > 4000 then
    raise exception 'That is too long. Put the long parts in a file in Resources.' using errcode = 'P0001';
  end if;
  label := private.contract_label(sent.version, sent.round);

  update public.app_contract_revisions r
  set status = case when approved then 'approved' else 'changes' end,
      answered_by = auth.uid(), answered_by_name = who,
      answered_by_email = (select u.email from public.app_client_users u where u.id = auth.uid()),
      answered_at = now(), answer_note = words, answer_device = device
  where r.id = revision;
  insert into public.app_contract_events (contract_id, revision_id, kind, side, actor_name, note)
  values (book.id, revision, case when approved then 'approved' else 'changes' end, 'client', who, words);

  update public.app_notifications n set read_at = now()
  where n.profile_id = auth.uid() and n.kind = 'contract'
    and n.href = private.client_page(book.project_id, '/contract/' || book.id) and n.read_at is null;
  perform private.deliver_notification(
    private.project_runners(book.project_id), 'contract',
    left(who || case when approved then ' approved ' else ' wants changes in ' end || label || ' of ' || book.title, 160),
    left(case when words = '' then 'Approved from their own account.' else words end, 600),
    '/tasks/projects/' || book.project_id || '/contracts/' || book.id
  );
end;
$$;

-- Reading ---------------------------------------------------------------------------

create function public.app_contracts_of(home uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(x.item order by x.moved desc), '[]'::jsonb)
  from (
    select last.moved, jsonb_build_object(
      'id', c.id, 'title', c.title, 'version', last.version, 'round', last.round,
      'status', last.status, 'sign_state', last.sign_state, 'moved_at', last.moved,
      'sent_by_name', last.sent_by_name
    ) as item
    from public.app_contracts c
    cross join lateral (
      select r.version, r.round, r.status, r.sign_state, r.sent_by_name,
        greatest(r.created_at, r.sent_at, r.answered_at, r.sign_changed_at) as moved
      from public.app_contract_revisions r
      where r.contract_id = c.id and (r.status <> 'draft' or private.runs_project(c.project_id))
      order by r.version desc, r.round desc limit 1
    ) last
    where c.project_id = home and private.sees_contract(c.id)
  ) x
$$;

-- Everything but the text. The team also sees drafts, the device and signing problems.
create function public.app_contract(target uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', c.id, 'title', c.title, 'project', c.project_id, 'project_name', p.name, 'team', t.team,
    'revisions', (
      select jsonb_agg(jsonb_build_object(
        'id', r.id, 'version', r.version, 'round', r.round, 'status', r.status,
        'came_from', r.came_from, 'reason', r.reason,
        'created_by_name', r.created_by_name, 'created_at', r.created_at, 'saved_at', r.saved_at,
        'sent_by_name', r.sent_by_name, 'sent_at', r.sent_at,
        'answered_by_name', r.answered_by_name, 'answered_by_email', r.answered_by_email,
        'answered_at', r.answered_at, 'answer_note', r.answer_note,
        'answer_device', case when t.team then r.answer_device end,
        'doc_hash', r.doc_hash, 'sign_state', r.sign_state, 'sign_changed_at', r.sign_changed_at,
        'sign_problem', case when t.team then r.sign_problem end,
        'has_signed_file', r.signed_path is not null
      ) order by r.version, r.round)
      from public.app_contract_revisions r
      where r.contract_id = c.id and (t.team or r.status <> 'draft')
    ),
    'events', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', e.id, 'revision', e.revision_id, 'kind', e.kind, 'side', e.side,
        'actor_name', e.actor_name, 'note', case when t.team or e.kind <> 'failed' then e.note else '' end,
        'at', e.at
      ) order by e.at desc, e.id desc)
      from public.app_contract_events e
      where e.contract_id = c.id and (t.team or e.kind <> 'failed')
    ), '[]'::jsonb)
  )
  from public.app_contracts c
  join public.app_work_projects p on p.id = c.project_id
  cross join lateral (select private.runs_project(c.project_id) as team) t
  where c.id = target and private.sees_contract(c.id)
$$;

-- The text of one, and of the one before it to compare with.
create function public.app_contract_text(revision uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'doc', r.doc, 'title', c.title, 'version', r.version, 'round', r.round,
    'project_name', (select p.name from public.app_work_projects p where p.id = c.project_id),
    'approval', case when r.status = 'approved' then jsonb_build_object(
      'name', r.answered_by_name, 'email', r.answered_by_email, 'at', r.answered_at, 'hash', r.doc_hash
    ) end,
    'before', (
      select jsonb_build_object('id', b.id, 'version', b.version, 'round', b.round, 'doc', b.doc)
      from public.app_contract_revisions b
      where b.contract_id = r.contract_id and b.status <> 'draft'
        and (b.version, b.round) < (r.version, r.round)
      order by b.version desc, b.round desc limit 1
    )
  )
  from public.app_contract_revisions r
  join public.app_contracts c on c.id = r.contract_id
  where r.id = revision and private.sees_contract(c.id)
    and (r.status <> 'draft' or private.runs_project(c.project_id))
$$;

-- Who to email about something that was just sent.
create function public.app_contract_mail(revision uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'title', c.title, 'label', private.contract_label(r.version, r.round), 'contract', c.id,
    'project', p.id, 'project_name', p.name, 'sent_by', r.sent_by_name, 'reason', r.reason,
    'first', r.version = 1 and r.round = 0,
    'clients', coalesce((
      select jsonb_agg(jsonb_build_object(
        'name', coalesce(nullif(btrim(u.full_name), ''), u.email), 'email', u.email
      ))
      from public.app_client_users u where u.id = any (private.project_clients(p.id))
    ), '[]'::jsonb)
  )
  from public.app_contract_revisions r
  join public.app_contracts c on c.id = r.contract_id
  join public.app_work_projects p on p.id = c.project_id
  where r.id = revision and r.status = 'sent'
$$;

-- Signing, only for the server ------------------------------------------------------

create function private.contract_letter(revision uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', r.id, 'contract', c.id, 'title', c.title, 'project', c.project_id, 'project_name', p.name,
    'label', private.contract_label(r.version, r.round), 'doc', r.doc, 'status', r.status,
    'name', r.answered_by_name, 'email', r.answered_by_email, 'approved_at', r.answered_at,
    'doc_hash', r.doc_hash, 'sign_state', r.sign_state, 'document_id', r.sign_document_id,
    'signed_path', r.signed_path
  )
  from public.app_contract_revisions r
  join public.app_contracts c on c.id = r.contract_id
  join public.app_work_projects p on p.id = c.project_id
  where r.id = revision
$$;

-- Marks it as being sent and gives back what to send, so two runs never send it twice.
create function public.app_contract_sign_claim(revision uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.app_contract_revisions r
  set sign_state = 'sending', sign_changed_at = now(), sign_problem = null, sign_document_id = null
  where r.id = revision and r.status = 'approved'
    and (
      r.sign_state in ('none', 'failed', 'declined', 'expired', 'cancelled')
      or (r.sign_state = 'sending' and r.sign_changed_at < now() - interval '10 minutes')
    )
    -- Only the newest approved version is signed.
    and not exists (
      select 1 from public.app_contract_revisions n
      where n.contract_id = r.contract_id and n.status = 'approved' and n.version > r.version
    );
  if not found then
    return null;
  end if;
  return private.contract_letter(revision);
end;
$$;

create function public.app_contract_signing(revision uuid, state text, document_id text, detail text, file text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  now_is public.app_contract_revisions;
  book public.app_contracts;
  label text;
begin
  select * into now_is from public.app_contract_revisions r where r.id = revision for update;
  -- Signed is the end. The same news twice changes nothing.
  if now_is.id is null or now_is.status <> 'approved'
    or now_is.sign_state = 'signed' or now_is.sign_state = state then
    return null;
  end if;
  update public.app_contract_revisions r
  set sign_state = state, sign_changed_at = now(), sign_checked_at = now(),
      sign_document_id = coalesce(document_id, r.sign_document_id),
      sign_problem = left(nullif(btrim(coalesce(detail, '')), ''), 500),
      signed_path = coalesce(file, r.signed_path)
  where r.id = revision;
  select * into book from public.app_contracts c where c.id = now_is.contract_id;
  label := private.contract_label(now_is.version, now_is.round);

  insert into public.app_contract_events (contract_id, revision_id, kind, side, actor_name, note)
  values (
    book.id, revision, case when state = 'sent' then 'sign_sent' else state end,
    case when state in ('signed', 'declined') then 'client' else 'system' end,
    case when state in ('signed', 'declined') then coalesce(now_is.answered_by_name, '') else '' end,
    left(btrim(coalesce(detail, '')), 500)
  );

  if state = 'sent' then
    perform private.tell_clients(
      array[now_is.answered_by], 'contract', 'Please sign ' || book.title,
      label || ' is in your email. Open the email from BoldSign to sign it.', private.client_page(book.project_id, '/contract/' || book.id)
    );
  elsif state = 'signed' then
    perform private.tell_clients(
      private.project_clients(book.project_id), 'contract', book.title || ' is signed',
      label || '. The signed copy is on your Contract page.', private.client_page(book.project_id, '/contract/' || book.id)
    );
  end if;
  if state in ('signed', 'declined', 'expired', 'failed') then
    perform private.deliver_notification(
      private.project_runners(book.project_id), 'contract',
      left(book.title || ', ' || label || case state
        when 'signed' then ' is signed'
        when 'declined' then ' was not signed'
        when 'expired' then ': the time to sign is over'
        else ' was not sent to sign'
      end, 160),
      case when state = 'signed' then 'Signed by ' || coalesce(now_is.answered_by_name, 'the client')
        else left(coalesce(nullif(btrim(coalesce(detail, '')), ''), 'Open the contract to send it again.'), 600) end,
      '/tasks/projects/' || book.project_id || '/contracts/' || book.id
    );
  end if;
  return private.contract_letter(revision);
end;
$$;

create function public.app_contract_by_document(document_id text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select private.contract_letter(r.id) from public.app_contract_revisions r
  where r.sign_document_id = app_contract_by_document.document_id
$$;

-- Older versions still waiting for a signature when a newer one is approved.
create function public.app_contract_outdated(revision uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(private.contract_letter(o.id)), '[]'::jsonb)
  from public.app_contract_revisions r
  join public.app_contract_revisions o
    on o.contract_id = r.contract_id and o.version < r.version and o.sign_state = 'sent'
  where r.id = revision and r.status = 'approved'
$$;

-- A few that wait for a signature, to ask BoldSign about when its news did not arrive.
create function public.app_contract_unsigned()
returns jsonb
language sql
security definer
set search_path = ''
as $$
  with few as (
    select r.id from public.app_contract_revisions r
    where r.sign_state = 'sent' and r.sign_checked_at < now() - interval '1 hour'
    order by r.sign_checked_at limit 5
    for update skip locked
  ), asked as (
    update public.app_contract_revisions r set sign_checked_at = now()
    from few f where r.id = f.id returning r.id
  )
  select coalesce(jsonb_agg(private.contract_letter(a.id)), '[]'::jsonb) from asked a
$$;

-- A signed file, for whoever may see the contract.
create function public.app_contract_signed_path(revision uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select r.signed_path from public.app_contract_revisions r
  where r.id = revision and private.sees_contract(r.contract_id)
$$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('app-contract-files', 'app-contract-files', false, 52428800, array['application/pdf'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

revoke all on function
  private.app_contract_sent_stays(),
  private.contract_label(integer, integer),
  private.sees_contract(uuid),
  private.contract_letter(uuid),
  public.app_contract_add(uuid, text),
  public.app_contract_rename(uuid, text),
  public.app_contract_revise(uuid),
  public.app_contract_write(uuid, jsonb, text, text, timestamptz),
  public.app_contract_discard(uuid),
  public.app_contract_send(uuid),
  public.app_contract_opened(uuid),
  public.app_contract_answer(uuid, boolean, text, jsonb),
  public.app_contracts_of(uuid),
  public.app_contract(uuid),
  public.app_contract_text(uuid),
  public.app_contract_mail(uuid),
  public.app_contract_sign_claim(uuid),
  public.app_contract_signing(uuid, text, text, text, text),
  public.app_contract_by_document(text),
  public.app_contract_outdated(uuid),
  public.app_contract_unsigned(),
  public.app_contract_signed_path(uuid)
from public, anon, authenticated;
grant execute on function
  public.app_contract_add(uuid, text),
  public.app_contract_rename(uuid, text),
  public.app_contract_revise(uuid),
  public.app_contract_write(uuid, jsonb, text, text, timestamptz),
  public.app_contract_discard(uuid),
  public.app_contract_send(uuid),
  public.app_contract_opened(uuid),
  public.app_contract_answer(uuid, boolean, text, jsonb),
  public.app_contracts_of(uuid),
  public.app_contract(uuid),
  public.app_contract_text(uuid),
  public.app_contract_signed_path(uuid)
to authenticated;
grant execute on function
  public.app_contract_mail(uuid),
  public.app_contract_sign_claim(uuid),
  public.app_contract_signing(uuid, text, text, text, text),
  public.app_contract_by_document(text),
  public.app_contract_outdated(uuid),
  public.app_contract_unsigned()
to service_role;
