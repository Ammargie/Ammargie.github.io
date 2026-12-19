-- ============================================================
-- MARO flashcards - undoes the duplicate policies and fixes the
-- "Auth RLS Initialization Plan" warnings, working from the policies
-- that are actually in the database rather than from their names.
-- Supabase -> SQL Editor -> New query -> paste all -> Run. Safe to run twice.
--
-- Step 1 removes only the policies the previous block added, and only where
-- the table already had a policy for the same command. Nothing else is dropped.
-- Step 2 rewrites the stored expression of every remaining policy on these
-- tables, changing auth.uid() to (select auth.uid()) and nothing else.
-- ============================================================

-- ---------- 1) drop the duplicates the previous block created ----------
do $$
declare r record;
begin
  for r in
    select p.tablename, p.policyname, p.cmd
    from pg_policies p
    where p.schemaname = 'public'
      and (p.tablename, p.policyname) in (
        ('profiles','profiles_insert_self'),
        ('profiles','profiles_update_self'),
        ('study_state','state_read'),
        ('study_state','state_insert'),
        ('study_state','state_update'),
        ('study_state','state_delete'),
        ('friendships','fr_read'),
        ('friendships','fr_insert'),
        ('friendships','fr_update'),
        ('friendships','fr_delete'),
        ('mcq_attempts','mcq own read'),
        ('mcq_attempts','mcq own insert'),
        ('mcq_attempts','mcq own update'),
        ('profile_privacy','privacy_own'),
        ('friend_privacy','friend_privacy_own')
      )
  loop
    if exists (
      select 1 from pg_policies q
      where q.schemaname = 'public'
        and q.tablename = r.tablename
        and q.cmd = r.cmd
        and q.policyname <> r.policyname
    ) then
      execute format('drop policy %I on public.%I', r.policyname, r.tablename);
      raise notice 'removed duplicate: %.%  (%)', r.tablename, r.policyname, r.cmd;
    else
      raise notice 'kept: %.%  (%) - the only policy for that command', r.tablename, r.policyname, r.cmd;
    end if;
  end loop;
end $$;

-- ---------- 2) wrap auth.uid() in every policy that still has one ----------
do $$
declare
  r    record;
  nq   text;
  nw   text;
  n_done int := 0;
begin
  for r in
    select policyname, tablename, qual, with_check
    from pg_policies
    where schemaname = 'public'
      and tablename in ('profiles','study_state','friendships',
                        'mcq_attempts','profile_privacy','friend_privacy')
      and (coalesce(qual, '') like '%auth.uid%' or coalesce(with_check, '') like '%auth.uid%')
  loop
    -- unwrap first so running this twice cannot nest the subquery, then wrap
    nq := regexp_replace(coalesce(r.qual, ''),       '\(select\s+auth\.uid\(\)\)', 'auth.uid()', 'g');
    nq := regexp_replace(nq,                         'auth\.uid\s*\(\s*\)',        '(select auth.uid())', 'g');
    nw := regexp_replace(coalesce(r.with_check, ''), '\(select\s+auth\.uid\(\)\)', 'auth.uid()', 'g');
    nw := regexp_replace(nw,                         'auth\.uid\s*\(\s*\)',        '(select auth.uid())', 'g');

    begin
      if r.qual is not null and r.with_check is not null then
        execute format('alter policy %I on public.%I using (%s) with check (%s)',
                       r.policyname, r.tablename, nq, nw);
      elsif r.qual is not null then
        execute format('alter policy %I on public.%I using (%s)',
                       r.policyname, r.tablename, nq);
      else
        execute format('alter policy %I on public.%I with check (%s)',
                       r.policyname, r.tablename, nw);
      end if;
      n_done := n_done + 1;
      raise notice 'wrapped: %.%', r.tablename, r.policyname;
    exception when others then
      raise notice 'could not rewrite %.% : %', r.tablename, r.policyname, sqlerrm;
    end;
  end loop;
  raise notice 'policies rewritten: %', n_done;
end $$;

-- ---------- 3) check: one line per table and command, with how many policies ----------
select tablename, cmd, count(*) as policies, string_agg(policyname, ', ' order by policyname) as names
from pg_policies
where schemaname = 'public'
  and tablename in ('profiles','study_state','friendships','mcq_attempts','profile_privacy','friend_privacy')
group by tablename, cmd
order by tablename, cmd;

-- ---------- 4) check: the full definitions ----------
select tablename, policyname, cmd, roles, qual, with_check
from pg_policies
where schemaname = 'public'
  and tablename in ('profiles','study_state','friendships','mcq_attempts','profile_privacy','friend_privacy')
order by tablename, policyname;
