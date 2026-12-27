-- ใต้ร่มไม้: ระบบ @username วางทั้งไฟล์ใน Supabase > SQL Editor แล้วกด Run (รันซ้ำได้)
-- รันไฟล์นี้ให้เสร็จก่อน แล้วค่อยเปิด Email provider
create extension if not exists pgcrypto with schema extensions;

create table if not exists public.profiles(
  user_id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique check (username ~ '^[a-z][a-z0-9_]{2,19}$'),
  updated_at timestamptz not null default now()
);
create table if not exists public.login_tries(
  id bigint generated always as identity primary key,
  username text not null, ip text not null, at timestamptz not null default now()
);
create index if not exists login_tries_at on public.login_tries(at);

alter table public.profiles enable row level security;
alter table public.login_tries enable row level security;
drop policy if exists "own profile" on public.profiles;
create policy "own profile" on public.profiles for select to authenticated using ((select auth.uid()) = user_id);
revoke all on public.profiles, public.login_tries from anon, authenticated;
grant select on public.profiles to authenticated;

-- ตั้งหรือเปลี่ยน @username
create or replace function public.claim_username(name text) returns text
language plpgsql security definer set search_path = '' as $$
declare u text := lower(btrim(name)); me uuid := auth.uid();
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if u is null or u !~ '^[a-z][a-z0-9_]{2,19}$' then raise exception 'username_bad'; end if;
  if u in ('admin','administrator','tairommai','support','system','official','root','staff','moderator','supabase','google') then raise exception 'username_taken'; end if;
  insert into public.profiles(user_id, username) values (me, u)
    on conflict (user_id) do update set username = excluded.username, updated_at = now();
  return u;
exception when unique_violation then raise exception 'username_taken';
end $$;

-- ชื่อนี้ว่างไหม (ต้องเข้าสู่ระบบก่อน)
create or replace function public.username_free(name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select not exists(select 1 from public.profiles where username = lower(btrim(name)) and user_id is distinct from auth.uid());
$$;

-- ตรวจ @username กับรหัสผ่าน บอกอีเมลเฉพาะตอนรหัสถูก และจำกัดจำนวนครั้ง
create or replace function public.username_login(name text, pass text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare u text := left(lower(btrim(coalesce(name, ''))), 40); h jsonb; addr text; em text; pw text; tid bigint;
begin
  begin h := current_setting('request.headers', true)::jsonb; exception when others then h := null; end;
  addr := left(coalesce(h->>'cf-connecting-ip', split_part(h->>'x-forwarded-for', ',', 1), '-'), 60);
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('login:' || u));
  delete from public.login_tries where at < now() - interval '1 hour';
  if (select count(*) from public.login_tries where username = u and at > now() - interval '15 minutes') >= 8
     or (addr <> '-' and (select count(*) from public.login_tries where ip = addr and at > now() - interval '15 minutes') >= 40) then
    return jsonb_build_object('error', 'too_many');
  end if;
  insert into public.login_tries(username, ip) values (u, addr) returning id into tid;
  select a.email, a.encrypted_password into em, pw from public.profiles p join auth.users a on a.id = p.user_id where p.username = u;
  if coalesce(pw, '') = '' then
    perform extensions.crypt(left(coalesce(pass, ''), 72), '$2a$10$7EqJtq98hPqEX7fNZaFWoOhi5CSGzWq6h1rPqG7n1qQ9h6z8b8b8a');
    return jsonb_build_object('error', 'invalid');
  end if;
  if extensions.crypt(coalesce(pass, ''), pw) is distinct from pw then return jsonb_build_object('error', 'invalid'); end if;
  delete from public.login_tries where id = tid or (username = u and ip = addr);
  return jsonb_build_object('email', em);
end $$;

revoke all on function public.claim_username(text), public.username_free(text), public.username_login(text, text) from public, anon, authenticated;
grant execute on function public.claim_username(text), public.username_free(text) to authenticated;
grant execute on function public.username_login(text, text) to anon, authenticated;

-- สมัครได้ผ่าน Google เท่านั้น และห้ามเปลี่ยนอีเมลเอง กันคนเอาอีเมลคนอื่นมาใช้
create or replace function public.guard_auth_users() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if coalesce(new.raw_app_meta_data->>'provider', 'email') = 'email' then raise exception 'google_only'; end if;
  elsif new.email is distinct from old.email or coalesce(new.email_change, '') <> coalesce(old.email_change, '') and coalesce(new.email_change, '') <> '' then
    raise exception 'email_locked';
  end if;
  return new;
end $$;
revoke all on function public.guard_auth_users() from public, anon, authenticated;
drop trigger if exists guard_auth_users on auth.users;
create trigger guard_auth_users before insert or update on auth.users for each row execute function public.guard_auth_users();

-- ผลลัพธ์: บัญชีที่สมัครด้วยอีเมลไว้ก่อนหน้านี้ ถ้ามีแถวขึ้น ให้ลบบัญชีนั้นก่อนเปิดใช้
select count(*) as old_email_accounts from auth.users where coalesce(raw_app_meta_data->>'provider', 'email') = 'email';
