-- ============================================================
-- MARO flashcards — "new from Ammar" notices
-- Supabase Dashboard -> SQL Editor -> New query -> paste all -> Run
-- Safe to run more than once. Needs the accounts script (it uses is_owner()).
-- ============================================================

create table if not exists public.announcements (
  id         uuid primary key default gen_random_uuid(),
  title      text not null,
  body       text,
  created_at timestamptz not null default now()
);
create index if not exists announcements_created_idx on public.announcements (created_at desc);

alter table public.announcements enable row level security;

-- every signed-in user can read the notices
drop policy if exists ann_read on public.announcements;
create policy ann_read on public.announcements
  for select to authenticated using (true);

-- only the owner writes them
drop policy if exists ann_insert on public.announcements;
create policy ann_insert on public.announcements
  for insert to authenticated with check (public.is_owner());

drop policy if exists ann_update on public.announcements;
create policy ann_update on public.announcements
  for update to authenticated using (public.is_owner()) with check (public.is_owner());

drop policy if exists ann_delete on public.announcements;
create policy ann_delete on public.announcements
  for delete to authenticated using (public.is_owner());

grant select, insert, update, delete on public.announcements to authenticated;
revoke all on public.announcements from anon;

select policyname, cmd from pg_policies
where schemaname = 'public' and tablename = 'announcements'
order by policyname;
