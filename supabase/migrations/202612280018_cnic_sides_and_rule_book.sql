-- The CNIC has two pictures: the front and the back.
alter table public.app_documents
  add column cnic_side text check (cnic_side in ('front', 'back')),
  add constraint app_documents_cnic_side_only check (cnic_side is null or document_type = 'id');

-- The first two pictures someone already has take the two places.
with numbered as (
  select d.id, row_number() over (partition by d.profile_id order by d.created_at, d.id) as place
  from public.app_documents d
  where d.document_type = 'id' and d.archived_at is null
)
update public.app_documents d
set cnic_side = case n.place when 1 then 'front' else 'back' end
from numbered n
where n.id = d.id and n.place <= 2;

create unique index app_documents_cnic_side_idx
  on public.app_documents (profile_id, cnic_side)
  where archived_at is null and cnic_side is not null;

-- The rule book: one page that the whole team reads. The Super Admin and Admins write it.
create table public.app_rule_book (
  id boolean primary key default true check (id),
  body jsonb not null
    check (jsonb_typeof(body) = 'object' and octet_length(body::text) <= 1000000),
  updated_by uuid references public.app_profiles (id) on delete set null,
  updated_at timestamptz not null default clock_timestamp()
);

alter table public.app_rule_book enable row level security;
revoke all on public.app_rule_book from public, anon, authenticated;
grant select on public.app_rule_book to authenticated;
create policy "the team reads the rule book" on public.app_rule_book
  for select to authenticated using ((select private.has_active_account()));

-- Gives back the time it was saved, or null when someone else saved it since "seen".
create function public.app_rule_book_save(new_body jsonb, seen timestamptz)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  done timestamptz;
begin
  if not coalesce((select private.is_owner()), false) then
    raise exception 'Only a Super Admin or an Admin can change this.' using errcode = '42501';
  end if;
  if seen is null then
    insert into public.app_rule_book (body, updated_by) values (new_body, auth.uid())
    on conflict (id) do nothing
    returning updated_at into done;
  else
    update public.app_rule_book b
    set body = new_body, updated_by = auth.uid(), updated_at = clock_timestamp()
    where b.id and b.updated_at = seen
    returning b.updated_at into done;
  end if;
  return done;
end;
$$;

revoke all on function public.app_rule_book_save(jsonb, timestamptz) from public, anon, authenticated;
grant execute on function public.app_rule_book_save(jsonb, timestamptz) to authenticated;
