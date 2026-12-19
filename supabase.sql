-- ============================================================
-- MARO flashcards — accounts, sync, friends, owner
-- Supabase Dashboard -> SQL Editor -> New query -> paste all -> Run
-- Safe to run more than once: it recreates its own policies/triggers.
-- ============================================================

-- 1) Tables --------------------------------------------------
create table if not exists public.profiles (
  id         uuid primary key references auth.users(id) on delete cascade,
  username   text,
  avatar     text not null default 'a1',
  is_owner   boolean not null default false,
  created_at timestamptz not null default now(),
  last_seen  timestamptz not null default now()
);
create unique index if not exists profiles_username_key on public.profiles (lower(username));

create table if not exists public.study_state (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.friendships (
  id         uuid primary key default gen_random_uuid(),
  requester  uuid not null references auth.users(id) on delete cascade,
  addressee  uuid not null references auth.users(id) on delete cascade,
  status     text not null default 'pending' check (status in ('pending','accepted','declined')),
  created_at timestamptz not null default now(),
  constraint friendships_pair_key unique (requester, addressee),
  constraint friendships_no_self check (requester <> addressee)
);
create index if not exists friendships_requester_idx on public.friendships (requester);
create index if not exists friendships_addressee_idx on public.friendships (addressee);

-- 2) A new sign-up gets a profile row automatically ----------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id) values (new.id) on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 3) The owner flag can never be set from the app ------------
create or replace function public.protect_owner_flag()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.is_owner is distinct from old.is_owner and auth.uid() is not null then
    raise exception 'is_owner is read-only from the app';
  end if;
  return new;
end $$;

drop trigger if exists profiles_protect_owner on public.profiles;
create trigger profiles_protect_owner
  before update on public.profiles
  for each row execute function public.protect_owner_flag();

-- 4) Helper the policies use to recognise the owner ----------
create or replace function public.is_owner()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select p.is_owner from public.profiles p where p.id = auth.uid()), false);
$$;
revoke all on function public.is_owner() from public;
grant execute on function public.is_owner() to authenticated;

-- 5) Row level security --------------------------------------
alter table public.profiles    enable row level security;
alter table public.study_state enable row level security;
alter table public.friendships enable row level security;

-- profiles: readable by any signed-in user (friends search), writable only by its owner
drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles
  for select to authenticated using (true);

drop policy if exists profiles_insert_self on public.profiles;
create policy profiles_insert_self on public.profiles
  for insert to authenticated with check (id = auth.uid() and is_owner = false);

drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- study_state: each user reads/writes only their own row; the owner may read all of them (stats page)
drop policy if exists state_read on public.study_state;
create policy state_read on public.study_state
  for select to authenticated using (user_id = auth.uid() or public.is_owner());

drop policy if exists state_insert on public.study_state;
create policy state_insert on public.study_state
  for insert to authenticated with check (user_id = auth.uid());

drop policy if exists state_update on public.study_state;
create policy state_update on public.study_state
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists state_delete on public.study_state;
create policy state_delete on public.study_state
  for delete to authenticated using (user_id = auth.uid());

-- friendships: only the two people in a row (and the owner, for the stats page) can see it
drop policy if exists fr_read on public.friendships;
create policy fr_read on public.friendships
  for select to authenticated using (requester = auth.uid() or addressee = auth.uid() or public.is_owner());

drop policy if exists fr_insert on public.friendships;
create policy fr_insert on public.friendships
  for insert to authenticated with check (requester = auth.uid() and status = 'pending');

drop policy if exists fr_update on public.friendships;
create policy fr_update on public.friendships
  for update to authenticated using (addressee = auth.uid() or requester = auth.uid())
  with check (addressee = auth.uid() or requester = auth.uid());

drop policy if exists fr_delete on public.friendships;
create policy fr_delete on public.friendships
  for delete to authenticated using (requester = auth.uid() or addressee = auth.uid());

-- 6) Privileges ---------------------------------------------
grant usage on schema public to authenticated;
grant select, insert, update on public.profiles to authenticated;
grant select, insert, update, delete on public.study_state to authenticated;
grant select, insert, update, delete on public.friendships to authenticated;
revoke all on public.profiles, public.study_state, public.friendships from anon;

-- 7) Check: this should list the policies above ---------------
select tablename, policyname, cmd
from pg_policies
where schemaname = 'public' and tablename in ('profiles','study_state','friendships')
order by tablename, policyname;
