-- Angels store: simple staff logins (username + password), made by the owner from the staff page.
-- A staff username "sara" becomes the login email "sara@staff.angels.invalid". The ".invalid" ending is reserved,
-- so no mail can ever go to it. The owner signs in with his own real email instead.
-- Passwords are hashed with bcrypt here (pgcrypto), the same way Supabase Auth stores them; they are never kept in plain text.
-- Only the owner (public.app_owner) can call these functions, and only for staff.angels.invalid logins.

create or replace function public.staff_email(username text) returns text
language sql immutable set search_path = '' as $$
  select lower(trim(username)) || '@staff.angels.invalid'
$$;

create or replace function public.create_staff_login(username text, password text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  u text := lower(trim(coalesce(username, '')));
  em text;
  uid uuid := gen_random_uuid();
begin
  if not public.is_owner() then raise exception 'denied' using errcode = '42501'; end if;
  if u !~ '^[a-z0-9][a-z0-9._-]{2,19}$' then raise exception 'bad_username' using errcode = '22023'; end if;
  if length(coalesce(password, '')) < 8 or length(password) > 72 then raise exception 'bad_password' using errcode = '22023'; end if;
  em := public.staff_email(u);
  if exists (select 1 from auth.users x where lower(x.email) = em) then raise exception 'username_taken' using errcode = '23505'; end if;

  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change, email_change_token_current,
    phone_change, phone_change_token, reauthentication_token)
  values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', em,
    extensions.crypt(password, extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb, jsonb_build_object('username', u), now(), now(),
    '', '', '', '', '', '', '', '');

  insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (uid::text, uid, jsonb_build_object('sub', uid::text, 'email', em, 'email_verified', true, 'phone_verified', false),
    'email', null, now(), now());

  return em;
end $$;

create or replace function public.set_staff_password(username text, password text) returns void
language plpgsql security definer set search_path = '' as $$
declare em text := public.staff_email(coalesce(username, ''));
begin
  if not public.is_owner() then raise exception 'denied' using errcode = '42501'; end if;
  if length(coalesce(password, '')) < 8 or length(password) > 72 then raise exception 'bad_password' using errcode = '22023'; end if;
  update auth.users set encrypted_password = extensions.crypt(password, extensions.gen_salt('bf')), updated_at = now()
    where lower(email) = em;
  if not found then raise exception 'no_such_login' using errcode = 'P0002'; end if;
  -- sign the old sessions out
  delete from auth.sessions s using auth.users x where lower(x.email) = em and s.user_id = x.id;
end $$;

create or replace function public.remove_staff_login(username text) returns void
language plpgsql security definer set search_path = '' as $$
declare em text := public.staff_email(coalesce(username, ''));
begin
  if not public.is_owner() then raise exception 'denied' using errcode = '42501'; end if;
  delete from auth.users where lower(email) = em;   -- identities and sessions go with it
end $$;

revoke all on function public.staff_email(text) from public, anon;
revoke all on function public.create_staff_login(text, text) from public, anon;
revoke all on function public.set_staff_password(text, text) from public, anon;
revoke all on function public.remove_staff_login(text) from public, anon;
grant execute on function public.staff_email(text) to authenticated;
grant execute on function public.create_staff_login(text, text) to authenticated;
grant execute on function public.set_staff_password(text, text) to authenticated;
grant execute on function public.remove_staff_login(text) to authenticated;
