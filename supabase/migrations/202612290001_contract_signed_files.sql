-- Contracts are signed outside the app (29 Dec 2026).
-- The team uploads the signed copy here, and the evidence that it was signed.

drop function if exists public.app_contract_sign_claim(uuid);
drop function if exists public.app_contract_signing(uuid, text, text, text, text);
drop function if exists public.app_contract_by_document(text);
drop function if exists public.app_contract_outdated(uuid);
drop function if exists public.app_contract_unsigned();
drop function if exists private.contract_letter(uuid);
drop function if exists public.app_contract_signed_path(uuid);

update public.app_contract_revisions set sign_state = 'none' where sign_state not in ('none', 'signed');
alter table public.app_contract_revisions
  drop constraint app_contract_revisions_sign_state_check,
  drop column sign_document_id,
  drop column sign_checked_at,
  drop column sign_problem,
  add column evidence_path text,
  add constraint app_contract_revisions_sign_state_check check (sign_state in ('none', 'signed'));

delete from public.app_contract_events where kind in ('sign_sent', 'declined', 'expired', 'cancelled', 'failed');
alter table public.app_contract_events
  drop constraint app_contract_events_kind_check,
  add constraint app_contract_events_kind_check
    check (kind in ('sent', 'opened', 'changes', 'approved', 'signed', 'files'));

update storage.buckets
set allowed_mime_types = array['application/pdf', 'image/png', 'image/jpeg', 'image/webp']
where id = 'app-contract-files';

-- The first folder is the project, the second is who uploads.
create policy contract_files_insert on storage.objects
  for insert to authenticated with check (
    bucket_id = 'app-contract-files'
    and split_part(name, '/', 2) = (select auth.uid())::text
    and private.runs_project(private.client_file_project(name))
  );
create policy contract_files_select on storage.objects
  for select to authenticated using (
    bucket_id = 'app-contract-files'
    and private.runs_project(private.client_file_project(name))
  );

-- A file this person just uploaded for this project, or null when none was picked.
create function private.contract_file(home uuid, file text)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if nullif(file, '') is null then
    return null;
  end if;
  if not starts_with(file, home || '/' || auth.uid() || '/') or not exists (
    select 1 from storage.objects o where o.bucket_id = 'app-contract-files' and o.name = file
  ) then
    raise exception 'The file did not upload. Try again.' using errcode = 'P0001';
  end if;
  return file;
end;
$$;

-- Tells the client and the others who run the project.
create function private.contract_is_signed(book public.app_contracts, label text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  page text := private.client_page(book.project_id, '/contract/' || book.id);
begin
  update public.app_notifications n set read_at = now()
  where n.kind = 'contract' and n.href = page and n.read_at is null;
  perform private.tell_clients(
    private.project_clients(book.project_id), 'contract', book.title || ' is signed',
    label || '. The signed copy is on your Contract page.', page
  );
  perform private.deliver_notification(
    private.project_runners(book.project_id), 'contract',
    left(book.title || ', ' || label || ' is signed', 160),
    'Uploaded by ' || coalesce(private.actor_name(), 'the team'),
    '/tasks/projects/' || book.project_id || '/contracts/' || book.id
  );
end;
$$;

-- Adds or changes the signed files of a version. Gives back the files it replaced.
create function public.app_contract_sign(revision uuid, signed text, evidence text)
returns text[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  book public.app_contracts;
  was public.app_contract_revisions;
begin
  select c.* into book from public.app_contracts c
  join public.app_contract_revisions r on r.contract_id = c.id
  where r.id = revision and private.runs_project(c.project_id) for update of c;
  select * into was from public.app_contract_revisions r where r.id = revision for update;
  if book.id is null then
    raise exception 'That contract was not found.' using errcode = 'P0001';
  end if;
  if was.status not in ('sent', 'approved') then
    raise exception 'Only a contract the client has, or approved, can be signed.' using errcode = 'P0001';
  end if;
  signed := private.contract_file(book.project_id, signed);
  evidence := private.contract_file(book.project_id, evidence);
  if signed is null and was.signed_path is null then
    raise exception 'Add the signed contract first.' using errcode = 'P0001';
  end if;
  if signed is null and evidence is null then
    raise exception 'Pick a file first.' using errcode = 'P0001';
  end if;

  update public.app_contract_revisions r
  set status = 'approved', sign_state = 'signed', sign_changed_at = now(),
      signed_path = coalesce(signed, r.signed_path), evidence_path = coalesce(evidence, r.evidence_path)
  where r.id = revision;
  insert into public.app_contract_events (contract_id, revision_id, kind, side, actor_name)
  values (book.id, revision, case when was.sign_state = 'signed' then 'files' else 'signed' end,
    'team', coalesce(private.actor_name(), ''));
  if was.sign_state <> 'signed' then
    perform private.contract_is_signed(book, private.contract_label(was.version, was.round));
  end if;
  return array_remove(array[
    case when signed is not null then was.signed_path end,
    case when evidence is not null then was.evidence_path end
  ], null);
end;
$$;

-- A contract that was written and signed outside the app.
create function public.app_contract_add_signed(home uuid, new_title text, signed text, evidence text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  book public.app_contracts;
  who text := coalesce(private.actor_name(), '');
  made uuid;
begin
  if not coalesce(private.runs_project(home), false) then
    raise exception 'Only the project''s manager can add a contract.' using errcode = '42501';
  end if;
  if length(btrim(coalesce(new_title, ''))) not between 1 and 160 then
    raise exception 'Give the contract a name.' using errcode = 'P0001';
  end if;
  signed := private.contract_file(home, signed);
  evidence := private.contract_file(home, evidence);
  if signed is null then
    raise exception 'Add the signed contract first.' using errcode = 'P0001';
  end if;
  insert into public.app_contracts (project_id, title, created_by)
  values (home, btrim(new_title), auth.uid()) returning * into book;
  insert into public.app_contract_revisions
    (contract_id, version, round, status, created_by_name, sign_state, sign_changed_at, signed_path, evidence_path)
  values (book.id, 1, 0, 'approved', who, 'signed', now(), signed, evidence) returning id into made;
  insert into public.app_contract_events (contract_id, revision_id, kind, side, actor_name)
  values (book.id, made, 'signed', 'team', who);
  perform private.contract_is_signed(book, 'V1');
  return book.id;
end;
$$;

-- Where the signed files are, for whoever may see the contract.
create function public.app_contract_files(revision uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('signed', r.signed_path, 'evidence', r.evidence_path)
  from public.app_contract_revisions r
  where r.id = revision and private.sees_contract(r.contract_id)
$$;

create or replace function public.app_contract(target uuid)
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
        'has_signed_file', r.signed_path is not null, 'has_evidence', r.evidence_path is not null
      ) order by r.version, r.round)
      from public.app_contract_revisions r
      where r.contract_id = c.id and (t.team or r.status <> 'draft')
    ),
    'events', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', e.id, 'revision', e.revision_id, 'kind', e.kind, 'side', e.side,
        'actor_name', e.actor_name, 'note', e.note, 'at', e.at
      ) order by e.at desc, e.id desc)
      from public.app_contract_events e
      where e.contract_id = c.id
    ), '[]'::jsonb)
  )
  from public.app_contracts c
  join public.app_work_projects p on p.id = c.project_id
  cross join lateral (select private.runs_project(c.project_id) as team) t
  where c.id = target and private.sees_contract(c.id)
$$;

create or replace function public.app_contract_text(revision uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'doc', r.doc, 'title', c.title, 'version', r.version, 'round', r.round,
    'project_name', (select p.name from public.app_work_projects p where p.id = c.project_id),
    -- One that was signed outside without an answer here has no approval.
    'approval', case when r.status = 'approved' and r.answered_at is not null then jsonb_build_object(
      'name', r.answered_by_name, 'email', r.answered_by_email, 'at', r.answered_at, 'hash', r.doc_hash
    ) end,
    'before', (
      select jsonb_build_object('id', b.id, 'version', b.version, 'round', b.round, 'doc', b.doc)
      from public.app_contract_revisions b
      where b.contract_id = r.contract_id and b.sent_at is not null
        and (b.version, b.round) < (r.version, r.round)
      order by b.version desc, b.round desc limit 1
    )
  )
  from public.app_contract_revisions r
  join public.app_contracts c on c.id = r.contract_id
  where r.id = revision and private.sees_contract(c.id)
    and (r.status <> 'draft' or private.runs_project(c.project_id))
$$;

revoke all on function
  private.contract_file(uuid, text),
  private.contract_is_signed(public.app_contracts, text),
  public.app_contract_sign(uuid, text, text),
  public.app_contract_add_signed(uuid, text, text, text),
  public.app_contract_files(uuid)
from public, anon, authenticated;
grant execute on function
  public.app_contract_sign(uuid, text, text),
  public.app_contract_add_signed(uuid, text, text, text),
  public.app_contract_files(uuid)
to authenticated;
