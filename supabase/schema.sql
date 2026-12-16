-- Kawa: schemat bazy w Supabase.
-- Wklej całość w Supabase → SQL Editor → New query → Run.

-- Wszystkie dane aplikacji w jednej tabeli: tbl = nazwa tabeli w aplikacji, id = id rekordu.
create table if not exists public.records (
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  tbl        text        not null,
  id         text        not null,
  data       jsonb,
  deleted    boolean     not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, tbl, id)
);

create index if not exists records_user_updated on public.records (user_id, updated_at);

-- Czas zmiany zawsze z serwera (od niego zależy synchronizacja).
create or replace function public.records_touch() returns trigger
language plpgsql as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end $$;

drop trigger if exists records_touch on public.records;
create trigger records_touch before insert or update on public.records
  for each row execute function public.records_touch();

-- Bezpieczeństwo: każdy zalogowany widzi i zmienia wyłącznie własne dane.
alter table public.records enable row level security;

drop policy if exists "own records" on public.records;
create policy "own records" on public.records
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

revoke all on public.records from anon;
grant select, insert, update, delete on public.records to authenticated;

-- Dostęp dla klucza secret (service_role), np. do kopii zapasowej i dodawania kaw przez Claude.
grant select, insert, update, delete on public.records to service_role;
