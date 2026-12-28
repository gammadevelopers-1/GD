-- Payment reminders the Super Admin sends to a client. Nothing goes out by itself.

create table public.app_client_payments (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.app_work_projects (id) on delete cascade,
  title text not null check (length(btrim(title)) between 1 and 160),
  amount numeric(14, 2) not null check (amount > 0),
  currency text not null default 'USD' check (currency in ('USD', 'PKR')),
  due_on date,
  note text not null default '' check (length(note) <= 1000),
  -- The invoice, and the proof once it is paid. Both are shared files with the Invoices tag.
  invoice_id uuid references public.app_client_files (id) on delete set null,
  proof_id uuid references public.app_client_files (id) on delete set null,
  created_by uuid default auth.uid() references public.app_profiles (id) on delete set null,
  created_by_name text not null default '',
  created_at timestamptz not null default now(),
  reminded_at timestamptz not null default now(),
  paid_at timestamptz
);
create index app_client_payments_project on public.app_client_payments (project_id, created_at desc);

-- 5,00,000
create function private.money_text(amount numeric, currency text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case currency when 'USD' then '$' else 'PKR ' end
    || case when length(d.whole) <= 3 then d.whole else
      reverse(regexp_replace(reverse(left(d.whole, -3)), '(\d{2})(?=\d)', '\1,', 'g'))
      || ',' || right(d.whole, 3) end
    || case when amount <> trunc(amount) then '.' || split_part(to_char(amount, 'FM9999999999990.00'), '.', 2) else '' end
  from (select trunc(amount)::text as whole) d
$$;

create function private.app_client_payment_tell(target uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  select private.tell_clients(
    private.project_clients(p.project_id),
    'client_payment',
    'Payment reminder: ' || p.title,
    private.money_text(p.amount, p.currency)
      || coalesce(', due ' || to_char(p.due_on, 'FMDD Mon YYYY'), ''),
    private.client_page(p.project_id)
  )
  from public.app_client_payments p
  where p.id = target
$$;

create function private.app_client_payment_check()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.title := btrim(new.title);
  new.note := btrim(new.note);
  if tg_op = 'INSERT' then
    new.created_by := (select auth.uid());
    new.created_by_name := coalesce(private.actor_name(), '');
    if not exists (
      select 1 from public.app_work_project_clients c where c.project_id = new.project_id
    ) then
      raise exception 'Invite the client to this project first.' using errcode = 'P0001';
    end if;
  end if;
  if exists (
    select 1 from public.app_client_files f
    where f.id in (new.invoice_id, new.proof_id) and f.project_id <> new.project_id
  ) then
    raise exception 'That file belongs to another project.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger app_client_payment_check
  before insert or update on public.app_client_payments
  for each row execute function private.app_client_payment_check();

create function private.app_client_payment_added()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.app_client_payment_tell(new.id);
  return null;
end;
$$;
create trigger app_client_payment_added
  after insert on public.app_client_payments
  for each row execute function private.app_client_payment_added();

create function public.app_client_payment_remind(target uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  last timestamptz;
begin
  if not (select private.is_owner()) then
    raise exception 'Only a Super Admin can send payment reminders.' using errcode = '42501';
  end if;
  select p.reminded_at into last from public.app_client_payments p
  where p.id = target and p.paid_at is null for update;
  if last is null then
    raise exception 'That payment was not found, or it is paid.' using errcode = 'P0001';
  end if;
  if last > now() - interval '5 minutes' then
    raise exception 'You just sent this one. Wait a few minutes.' using errcode = 'P0001';
  end if;
  update public.app_client_payments p set reminded_at = now() where p.id = target;
  perform private.app_client_payment_tell(target);
end;
$$;

alter table public.app_client_payments enable row level security;
revoke all on public.app_client_payments from public, anon, authenticated;
grant select, delete on public.app_client_payments to authenticated;
grant insert (project_id, title, amount, currency, due_on, note, invoice_id)
  on public.app_client_payments to authenticated;
grant update (title, amount, currency, due_on, note, invoice_id, proof_id, paid_at)
  on public.app_client_payments to authenticated;

create policy "Super Admins and the client read payments" on public.app_client_payments
  for select to authenticated
  using ((select private.is_owner()) or private.is_work_client(project_id));
create policy "Super Admins add payments" on public.app_client_payments
  for insert to authenticated with check ((select private.is_owner()));
create policy "Super Admins change payments" on public.app_client_payments
  for update to authenticated
  using ((select private.is_owner())) with check ((select private.is_owner()));
create policy "Super Admins delete payments" on public.app_client_payments
  for delete to authenticated using ((select private.is_owner()));

alter table public.app_notifications drop constraint app_notifications_kind_known;
alter table public.app_notifications
  add constraint app_notifications_kind_known check (
    kind in (
      'env_access',
      'project_member',
      'project_lead',
      'week_planned',
      'task_assigned',
      'session_revoked',
      'sales_meeting',
      'sales_meeting_soon',
      'sales_notes_due',
      'sales_step',
      'sales_follow_up',
      'task_chat',
      'task_people',
      'team_chat',
      'channel_chat',
      'channel_people',
      'announcement',
      'contract',
      'client_meeting',
      'client_file',
      'client_payment'
    )
  );

revoke all on function
  private.money_text(numeric, text),
  private.app_client_payment_tell(uuid),
  private.app_client_payment_check(),
  private.app_client_payment_added(),
  public.app_client_payment_remind(uuid)
from public, anon, authenticated;
grant execute on function public.app_client_payment_remind(uuid) to authenticated;
