-- ============================================================
-- MARO flashcards - clears the "Auth RLS Initialization Plan" warnings
-- Supabase -> SQL Editor -> New query -> paste all -> Run.
-- Nothing about who can do what changes: same tables, same policy names,
-- same commands, same roles, same conditions. The only difference is that
-- auth.uid() is wrapped as (select auth.uid()) so Postgres evaluates it once
-- per query instead of once per row.
-- Safe to run more than once.
-- ============================================================

-- ---------- 1) profiles ----------
drop policy if exists profiles_insert_self on public.profiles;
create policy profiles_insert_self on public.profiles
  for insert to authenticated
  with check (id = (select auth.uid()) and is_owner = false);

drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- ---------- 2) study_state ----------
drop policy if exists state_read on public.study_state;
create policy state_read on public.study_state
  for select to authenticated
  using (user_id = (select auth.uid()) or public.is_owner());

drop policy if exists state_insert on public.study_state;
create policy state_insert on public.study_state
  for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists state_update on public.study_state;
create policy state_update on public.study_state
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists state_delete on public.study_state;
create policy state_delete on public.study_state
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- ---------- 3) friendships ----------
drop policy if exists fr_read on public.friendships;
create policy fr_read on public.friendships
  for select to authenticated
  using (requester = (select auth.uid()) or addressee = (select auth.uid()) or public.is_owner());

drop policy if exists fr_insert on public.friendships;
create policy fr_insert on public.friendships
  for insert to authenticated
  with check (requester = (select auth.uid()) and status = 'pending');

drop policy if exists fr_update on public.friendships;
create policy fr_update on public.friendships
  for update to authenticated
  using (addressee = (select auth.uid()) or requester = (select auth.uid()))
  with check (addressee = (select auth.uid()) or requester = (select auth.uid()));

drop policy if exists fr_delete on public.friendships;
create policy fr_delete on public.friendships
  for delete to authenticated
  using (requester = (select auth.uid()) or addressee = (select auth.uid()));

-- ---------- 4) the same warning on the other three tables ----------
-- These policies were written without a TO clause, so they apply to PUBLIC.
-- That is reproduced exactly: no TO clause here either.
drop policy if exists "mcq own read" on public.mcq_attempts;
create policy "mcq own read" on public.mcq_attempts
  for select
  using ((select auth.uid()) = user_id);

drop policy if exists "mcq own insert" on public.mcq_attempts;
create policy "mcq own insert" on public.mcq_attempts
  for insert
  with check ((select auth.uid()) = user_id);

drop policy if exists "mcq own update" on public.mcq_attempts;
create policy "mcq own update" on public.mcq_attempts
  for update
  using ((select auth.uid()) = user_id);

drop policy if exists privacy_own on public.profile_privacy;
create policy privacy_own on public.profile_privacy
  for all
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists friend_privacy_own on public.friend_privacy;
create policy friend_privacy_own on public.friend_privacy
  for all
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- ---------- 5) check: every policy on every table that holds user rows ----------
select tablename, policyname, cmd, roles, qual, with_check
from pg_policies
where schemaname = 'public'
  and tablename in ('profiles','study_state','friendships','mcq_attempts','profile_privacy','friend_privacy')
order by tablename, policyname;
