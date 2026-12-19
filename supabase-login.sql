-- MARO — sign in with a username instead of an email.
-- Run once in Supabase -> SQL editor. Nothing else changes.
--
-- It returns:
--   the account's email  -> username found and the password is right (the app then signs in normally)
--   'BAD'                -> the username exists but the password is wrong
--   null                 -> no account with that username
-- The email is only handed back when the password already matches, so a stranger
-- cannot use this to collect emails by trying usernames.

create or replace function public.login_email(uname text, pass text)
returns text
language plpgsql
stable
security definer
set search_path = public, auth, extensions
as $$
declare
  u_email text;
  u_hash  text;
begin
  select au.email, au.encrypted_password
    into u_email, u_hash
    from public.profiles p
    join auth.users au on au.id = p.id
   where lower(p.username) = lower(trim(uname))
   limit 1;

  if u_email is null then
    return null;
  end if;

  if u_hash is null or u_hash <> extensions.crypt(pass, u_hash) then
    return 'BAD';
  end if;

  return u_email;
end $$;

grant execute on function public.login_email(text, text) to anon, authenticated;
