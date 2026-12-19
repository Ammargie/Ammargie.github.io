-- MARO — privacy for friends' views.
-- Run this once in Supabase → SQL editor (it only adds tables and replaces 3 read functions).
-- A friend is not allowed to see your numbers unless you let them.

-- 1) master switch: hide everything from every friend
create table if not exists public.profile_privacy (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  hide_all   boolean not null default false,
  updated_at timestamptz not null default now()
);

-- 2) per-friend switch: hidden = true means this friend sees nothing
create table if not exists public.friend_privacy (
  user_id    uuid not null references auth.users(id) on delete cascade,
  friend_id  uuid not null references auth.users(id) on delete cascade,
  hidden     boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (user_id, friend_id)
);

alter table public.profile_privacy enable row level security;
alter table public.friend_privacy  enable row level security;

drop policy if exists privacy_own on public.profile_privacy;
create policy privacy_own on public.profile_privacy
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists friend_privacy_own on public.friend_privacy;
create policy friend_privacy_own on public.friend_privacy
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 3) the rule, in one place: does `who` hide their numbers from `viewer`?
create or replace function public.hides_from(who uuid, viewer uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when who is null or viewer is null or who = viewer then false
    else exists (select 1 from public.profile_privacy p where p.user_id = who and p.hide_all)
      or exists (select 1 from public.friend_privacy f where f.user_id = who and f.friend_id = viewer and f.hidden)
  end;
$$;

grant execute on function public.hides_from(uuid, uuid) to authenticated;

-- 4) ranking / progress — drop anyone who hides from me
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
  where (select uid from me) is not null
    and not public.hides_from(p.id, (select uid from me));
$$;

-- 5) per-chapter comparison — same rule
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
  if public.hides_from(target, me) then
    return '{}'::text[];
  end if;
  select coalesce(array_agg(e.k), '{}')
    into out_ids
    from public.study_state s,
         jsonb_each(coalesce(s.data->'status', '{}'::jsonb)) e(k, v)
   where s.user_id = target
     and (e.v #>> '{}') = 'known';
  return out_ids;
end $$;

-- 6) hard cards friends sent me — hidden friends' cards are not delivered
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
    and s.data->'sent' ? ((select uid from me)::text)
    and not public.hides_from(p.id, (select uid from me));
$$;
