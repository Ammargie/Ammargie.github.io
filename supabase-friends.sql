-- ============================================================
-- MARO flashcards — friend numbers (run AFTER the accounts script)
-- Supabase Dashboard -> SQL Editor -> New query -> paste all -> Run
-- Safe to run more than once. No new tables, no row access for anyone.
-- ============================================================

-- 1) are these two people accepted friends? ------------------
create or replace function public.are_friends(a uuid, b uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.friendships f
    where f.status = 'accepted'
      and ((f.requester = a and f.addressee = b) or (f.requester = b and f.addressee = a))
  );
$$;

-- 2) numbers for me and my friends only ----------------------
create or replace function public.friends_progress(since_ms bigint default 0)
returns table (u_id uuid, uname text, av text, n_known int, n_hard int, n_review int, n_custom int, n_today int, last_update timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  with me as (select auth.uid() as uid),
  circle as (
    select (select uid from me) as uid
    union
    select case when f.requester = (select uid from me) then f.addressee else f.requester end
    from public.friendships f
    where f.status = 'accepted'
      and (f.requester = (select uid from me) or f.addressee = (select uid from me))
  )
  select p.id,
         p.username,
         p.avatar,
         coalesce((select count(*) from jsonb_each(coalesce(s.data->'status', '{}'::jsonb)) e(k, v)
                    where (v #>> '{}') = 'known'), 0)::int,
         coalesce(jsonb_array_length(s.data->'hard'), 0)::int,
         coalesce(jsonb_array_length(s.data->'review'), 0)::int,
         coalesce(jsonb_array_length(s.data->'cards'), 0)::int,
         coalesce((select count(*) from jsonb_each(coalesce(s.data->'at', '{}'::jsonb)) e(k, v)
                    where (v #>> '{}') ~ '^[0-9]+$'
                      and (v #>> '{}')::bigint >= since_ms), 0)::int,
         s.updated_at
  from circle c
  join public.profiles p on p.id = c.uid
  left join public.study_state s on s.user_id = c.uid
  where (select uid from me) is not null;
$$;

-- 3) the ids one friend already knows (for the per-chapter view) ---
create or replace function public.friend_known(target uuid)
returns text[]
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  out_ids text[];
begin
  if me is null then
    raise exception 'sign in first';
  end if;
  if target <> me and not public.are_friends(me, target) then
    raise exception 'not friends';
  end if;
  select coalesce(array_agg(e.k), '{}')
    into out_ids
    from public.study_state s,
         jsonb_each(coalesce(s.data->'status', '{}'::jsonb)) e(k, v)
   where s.user_id = target
     and (e.v #>> '{}') = 'known';
  return out_ids;
end $$;

-- 4) hard cards a friend sent me -----------------------------
create or replace function public.friends_sent()
returns table (from_user uuid, uname text, av text, ids jsonb, sent_at bigint)
language sql
stable
security definer
set search_path = public
as $$
  with me as (select auth.uid() as uid),
  circle as (
    select case when f.requester = (select uid from me) then f.addressee else f.requester end as uid
    from public.friendships f
    where f.status = 'accepted'
      and (f.requester = (select uid from me) or f.addressee = (select uid from me))
  )
  select p.id,
         p.username,
         p.avatar,
         s.data->'sent'->((select uid from me)::text)->'ids',
         coalesce((s.data->'sent'->((select uid from me)::text)->>'at')::bigint, 0)
  from circle c
  join public.profiles p on p.id = c.uid
  join public.study_state s on s.user_id = c.uid
  where (select uid from me) is not null
    and s.data->'sent' ? ((select uid from me)::text);
$$;

-- 5) privileges: signed-in users only ------------------------
revoke all on function public.are_friends(uuid, uuid) from public, anon;
revoke all on function public.friends_progress(bigint) from public, anon;
revoke all on function public.friend_known(uuid) from public, anon;
revoke all on function public.friends_sent() from public, anon;
grant execute on function public.are_friends(uuid, uuid) to authenticated;
grant execute on function public.friends_progress(bigint) to authenticated;
grant execute on function public.friend_known(uuid) to authenticated;
grant execute on function public.friends_sent() to authenticated;

-- 6) check: these four lines should come back ---------------
select routine_name from information_schema.routines
where routine_schema = 'public'
  and routine_name in ('are_friends', 'friends_progress', 'friend_known', 'friends_sent')
order by routine_name;
