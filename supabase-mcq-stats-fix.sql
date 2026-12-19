-- ============================================================
-- MARO flashcards - clears the CRITICAL "Security Definer View" on public.mcq_stats
-- Supabase -> SQL Editor -> New query -> paste all -> Run.
-- Safe to run more than once. The site keeps reading public.mcq_stats unchanged:
-- same name, same three columns, same numbers.
-- ============================================================

-- 1) The class numbers now come from a function that runs with its owner's rights.
--    Identical query to the old view: count every account's attempts, per question.
--    It hands back aggregates only - a count and a sum per question - never a student's row.
create or replace function public.mcq_class_stats()
returns table (question_id text, attempts int, first_right int)
language sql
stable
security definer
set search_path = public
as $$
  select a.question_id,
         count(*)::int                                      as attempts,
         sum(case when a.first_try then 1 else 0 end)::int  as first_right
  from public.mcq_attempts a
  group by a.question_id;
$$;

revoke all on function public.mcq_class_stats() from public, anon;
grant execute on function public.mcq_class_stats() to authenticated;

-- 2) The view itself is rebuilt so it runs with the CALLER's rights, not the owner's.
--    That is the line that clears the warning. Columns and numbers are unchanged.
create or replace view public.mcq_stats as
select question_id, attempts, first_right
from public.mcq_class_stats();

alter view public.mcq_stats set (security_invoker = true);

comment on view public.mcq_stats is
  'Per-question class totals. security_invoker: the caller''s RLS applies to the view. The aggregate comes from mcq_class_stats(), which returns counts only, never rows.';

grant select on public.mcq_stats to authenticated;
revoke all on public.mcq_stats from anon;

-- 3) Housekeeping on the other functions: the two trigger functions are fired by the
--    database itself, so nobody needs to call them. Revoking stops them showing up.
revoke all on function public.handle_new_user()    from public, anon, authenticated;
revoke all on function public.protect_owner_flag() from public, anon, authenticated;

-- 4) The choice-share function already refuses anon; this makes that explicit.
revoke all on function public.mcq_choice_shares(text[]) from anon;

-- 5) Tell PostgREST the schema changed so the site sees it immediately.
notify pgrst, 'reload schema';

-- 6) Check. reloptions should read {security_invoker=true}.
select c.relname, c.reloptions
from pg_class c
where c.oid = 'public.mcq_stats'::regclass;

-- 7) Check. Every one of these should show security_definer = true and a pinned
--    search_path in the settings column.
select p.proname, p.prosecdef as security_definer, p.proconfig as settings
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('mcq_class_stats','mcq_choice_shares','login_email','is_owner',
                    'hides_from','are_friends','friends_progress','friend_known','friends_sent')
order by 1;
