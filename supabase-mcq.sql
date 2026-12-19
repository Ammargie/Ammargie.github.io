-- MARO — class difficulty for the MCQ mode.
-- Run this once in the Supabase dashboard of the project the site uses:
-- SQL Editor -> New query -> paste all of this -> Run. It is safe to run twice.

-- One row per student per question: whether their first attempt was right, and how many tries.
create table if not exists public.mcq_attempts (
  user_id      uuid        not null references auth.users(id) on delete cascade,
  question_id  text        not null,
  first_try    boolean     not null default false,
  tries        integer     not null default 1,
  updated_at   timestamptz not null default now(),
  primary key (user_id, question_id)
);

alter table public.mcq_attempts enable row level security;

-- a student can only read and write their own row
drop policy if exists "mcq own read"   on public.mcq_attempts;
drop policy if exists "mcq own insert" on public.mcq_attempts;
drop policy if exists "mcq own update" on public.mcq_attempts;

create policy "mcq own read"   on public.mcq_attempts for select using (auth.uid() = user_id);
create policy "mcq own insert" on public.mcq_attempts for insert with check (auth.uid() = user_id);
create policy "mcq own update" on public.mcq_attempts for update using (auth.uid() = user_id);

-- the class figure: totals only, no names, no per-student rows.
-- the view runs with its owner's rights, so it can count every row without exposing any of them.
create or replace view public.mcq_stats as
select
  question_id,
  count(*)::int                                        as attempts,
  sum(case when first_try then 1 else 0 end)::int      as first_right
from public.mcq_attempts
group by question_id;

grant select on public.mcq_stats to authenticated;

-- After running this, the site reads public.mcq_stats for each question it shows and
-- turns the numbers into a difficulty label only once a question has at least 5 attempts.
