-- แอดมินครบชุด: ระงับบัญชี สถิติรายวัน ปิดปรับปรุง ตอบข้อความ สำรองทั้งเว็บ (รันซ้ำได้ ข้อมูลไม่หาย)
alter table public.site add column if not exists maint jsonb;
alter table public.site add column if not exists backup_at timestamptz;
alter table public.feedback add column if not exists reply text check (char_length(reply) <= 500);
alter table public.feedback add column if not exists reply_at timestamptz;
alter table public.feedback add column if not exists seen boolean not null default true;
alter table public.feedback drop constraint if exists feedback_kind_check;
alter table public.feedback add constraint feedback_kind_check check (kind in ('bug','idea','note'));

create table if not exists public.visits(
  day date not null, user_id uuid not null references auth.users(id) on delete cascade, primary key (day, user_id));
create index if not exists visits_user on public.visits(user_id);
create table if not exists public.bad_names(username text primary key, at timestamptz not null default now());
create table if not exists public.backup_keys(
  token uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade, at timestamptz not null default now());
create index if not exists backup_keys_user on public.backup_keys(user_id);
alter table public.visits enable row level security;
alter table public.bad_names enable row level security;
alter table public.backup_keys enable row level security;
revoke all on public.visits, public.bad_names, public.backup_keys from anon, authenticated;
-- เริ่มกราฟจากวันที่มีการแก้ข้อมูลที่ผ่านมา
insert into public.visits(day, user_id) select distinct (updated_at at time zone 'Asia/Bangkok')::date, user_id from public.docs where updated_at > now() - interval '30 days' on conflict do nothing;

create or replace function public.seen() returns void
language plpgsql security definer set search_path = '' as $$
declare d date := (now() at time zone 'Asia/Bangkok')::date;
begin
  if auth.uid() is null then return; end if;
  insert into public.visits(day, user_id) values (d, auth.uid()) on conflict do nothing;
  if found then delete from public.visits where day < d - 60; end if;
end $$;

create or replace function public.site_get() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('cfg', s.cfg, 'note', case when s.note->>'until' is null or (s.note->>'until')::timestamptz > now() then s.note end,
    'maint', case when s.maint->>'until' is null or (s.maint->>'until')::timestamptz > now() then s.maint end) from public.site s where s.id = 1;
$$;

create or replace function public.site_stats() returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when public.is_owner() then (
    with d as (select (now() at time zone 'Asia/Bangkok')::date t)
    select jsonb_build_object(
      'users', (select count(*) from auth.users),
      'new7', (select count(*) from auth.users where (created_at at time zone 'Asia/Bangkok')::date > d.t - 7),
      'today', (select count(*) from public.visits where day = d.t),
      'week', (select count(distinct user_id) from public.visits where day > d.t - 7),
      'named', (select count(*) from public.profiles),
      'pairs', (select count(*) from public.friendships where ok),
      'db', pg_database_size(current_database()),
      'bk', (select backup_at from public.site where id = 1),
      'days', (select jsonb_agg(jsonb_build_object('d', x::date, 'n', (select count(*) from public.visits v where v.day = x::date),
          'j', (select count(*) from auth.users u where (u.created_at at time zone 'Asia/Bangkok')::date = x::date)) order by x)
        from generate_series(d.t - 13, d.t, interval '1 day') x)) from d) end;
$$;

-- mins: ปิดกี่นาที, 0 = จนกว่าจะเปิดเอง, null = เปิดเว็บ
create or replace function public.site_maint(mins int) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_owner() then return 'no'; end if;
  if mins < 0 or mins > 1440 then return 'bad'; end if;
  update public.site set updated_at = now(), maint = case when mins is not null then jsonb_build_object('on', true, 'until', case when mins > 0 then now() + make_interval(mins => mins) end) end where id = 1;
  return 'ok';
end $$;

-- ระงับบัญชี
create or replace function public.not_banned() returns boolean
language sql stable security definer set search_path = '' as $$ select not exists (select 1 from auth.users where id = auth.uid() and banned_until > now()); $$;
drop policy if exists "not banned ins" on public.docs;
drop policy if exists "not banned upd" on public.docs;
drop policy if exists "not banned del" on public.docs;
create policy "not banned ins" on public.docs as restrictive for insert to authenticated with check ((select public.not_banned()));
create policy "not banned upd" on public.docs as restrictive for update to authenticated using ((select public.not_banned())) with check ((select public.not_banned()));
create policy "not banned del" on public.docs as restrictive for delete to authenticated using ((select public.not_banned()));
create or replace function public.ban_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not public.not_banned() then raise exception 'user_banned'; end if;
  return new;
end $$;
drop trigger if exists ban_guard on public.cards;
drop trigger if exists ban_guard on public.friendships;
drop trigger if exists ban_guard on public.cheers;
drop trigger if exists ban_guard on public.feedback;
drop trigger if exists ban_guard on public.profiles;
create trigger ban_guard before insert or update on public.cards for each row execute function public.ban_guard();
create trigger ban_guard before insert or update on public.friendships for each row execute function public.ban_guard();
create trigger ban_guard before insert on public.cheers for each row execute function public.ban_guard();
create trigger ban_guard before insert on public.feedback for each row execute function public.ban_guard();
create trigger ban_guard before insert or update on public.profiles for each row execute function public.ban_guard();

create or replace function public.admin_find(name text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when public.is_owner() then (select jsonb_build_object('id', p.user_id, 'u', p.username, 'at', a.created_at, 'ban', case when a.banned_until > now() then a.banned_until end,
    'own', exists (select 1 from public.admins where user_id = p.user_id)) from public.profiles p join auth.users a on a.id = p.user_id where p.username = lower(btrim(name))) end;
$$;
create or replace function public.admin_bans() returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when public.is_owner() then coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'u', p.username, 'ban', a.banned_until) order by p.username)
    from auth.users a left join public.profiles p on p.user_id = a.id where a.banned_until > now()), '[]') end;
$$;
-- days: 0 = ปลด, null = ไม่มีกำหนด
create or replace function public.admin_ban(who uuid, days int) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_owner() then return 'no'; end if;
  if days < 0 or days > 365 or exists (select 1 from public.admins where user_id = who) then return 'bad'; end if;
  update auth.users set banned_until = case when days = 0 then null when days is null then timestamptz '2999-01-01' else now() + make_interval(days => days) end where id = who;
  if not found then return 'bad'; end if;
  if days is distinct from 0 then
    delete from auth.sessions where user_id = who;
    update public.cards set read_at = null, beat = null where user_id = who;
  end if;
  return 'ok';
end $$;
-- เปลี่ยน @username ที่ไม่เหมาะสม และห้ามใช้ชื่อเดิมอีก
create or replace function public.admin_rename(who uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare o text; n text;
begin
  if not public.is_owner() then return 'no'; end if;
  if exists (select 1 from public.admins where user_id = who) then return 'bad'; end if;
  select username into o from public.profiles where user_id = who; if o is null then return 'bad'; end if;
  loop n := 'user' || lpad(floor(random() * 1000000)::int::text, 6, '0'); exit when not exists (select 1 from public.profiles where username = n); end loop;
  insert into public.bad_names(username) values (o) on conflict do nothing;
  update public.profiles set username = n, updated_at = now() where user_id = who;
  insert into public.feedback(user_id, kind, msg, done, reply, reply_at, seen) values (who, 'note', 'เรื่อง @username', true, 'ชื่อ @' || o || ' ไม่เหมาะกับที่นี่ เลยเปลี่ยนเป็น @' || n || ' ให้ก่อน ตั้งชื่อใหม่ได้ที่ ตั้งค่า > จัดการบัญชี', now(), false);
  return n;
end $$;
create or replace function public.bad_name_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.bad_names where username = new.username) then raise exception 'username_taken'; end if;
  return new;
end $$;
drop trigger if exists bad_name_guard on public.profiles;
create trigger bad_name_guard before insert or update of username on public.profiles for each row execute function public.bad_name_guard();

-- ข้อความและการตอบกลับ
create or replace function public.feedback_send(k text, m text, i text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or k is null or k not in ('bug','idea') then return 'no'; end if;
  perform pg_advisory_xact_lock(hashtext('fb' || auth.uid()::text));
  if (select count(*) from public.feedback where user_id = auth.uid() and kind <> 'note' and at > now() - interval '1 day') >= 5 then return 'limit'; end if;
  insert into public.feedback(user_id, kind, msg, info) values (auth.uid(), k, btrim(m), left(coalesce(i, ''), 80));
  return 'ok';
end $$;
create or replace function public.feedback_list() returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when public.is_owner() then
    coalesce((select jsonb_agg(x) from (select f.id, f.kind, f.msg, f.info, f.done, f.at, f.reply, p.username u from public.feedback f
      left join public.profiles p on p.user_id = f.user_id where f.kind <> 'note' order by f.done, f.at desc limit 100) x), '[]') end;
$$;
create or replace function public.feedback_reply(n bigint, t text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_owner() then return 'no'; end if;
  if char_length(btrim(coalesce(t, ''))) not between 1 and 500 then return 'bad'; end if;
  update public.feedback set reply = btrim(t), reply_at = now(), seen = false, done = true where id = n and kind <> 'note';
  return case when found then 'ok' else 'bad' end;
end $$;
create or replace function public.my_feedback() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((select jsonb_agg(x) from (select id, kind, msg, at, done, reply, seen from public.feedback where user_id = auth.uid() order by coalesce(reply_at, at) desc limit 20) x), '[]');
$$;
create or replace function public.my_feedback_seen() returns void
language sql security definer set search_path = '' as $$ update public.feedback set seen = true where user_id = auth.uid() and not seen; $$;

-- สำรองทั้งเว็บ: ต้องยืนยันรหัสผ่านก่อน กุญแจใช้ได้ 15 นาที อีเมลเก็บเป็นรหัสย่อย (sha256) เท่านั้น
create or replace function public.backup_open(pass text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); pw text; k uuid;
begin
  if not public.is_owner() then return jsonb_build_object('error', 'no'); end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('backup:' || me));
  if (select count(*) from public.login_tries where username = 'backup:' || me and at > now() - interval '15 minutes') >= 5 then return jsonb_build_object('error', 'too_many'); end if;
  select encrypted_password into pw from auth.users where id = me;
  if coalesce(pw, '') = '' then return jsonb_build_object('error', 'no_pass'); end if;
  if extensions.crypt(left(coalesce(pass, ''), 72), pw) is distinct from pw then
    insert into public.login_tries(username, ip) values ('backup:' || me, '-'); return jsonb_build_object('error', 'invalid'); end if;
  delete from public.backup_keys where user_id = me or at < now() - interval '15 minutes';
  insert into public.backup_keys(user_id) values (me) returning token into k;
  return jsonb_build_object('k', k);
end $$;
create or replace function public.backup_page(k uuid, u uuid, i text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r jsonb;
begin
  if not public.is_owner() or not exists (select 1 from public.backup_keys where token = k and user_id = auth.uid() and at > now() - interval '15 minutes') then return jsonb_build_object('error', 'expired'); end if;
  if u is null then
    return jsonb_build_object('total', (select count(*) from public.docs where box = 'main'),
      'users', (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'mail', encode(sha256(convert_to(lower(coalesce(a.email, '')), 'UTF8')), 'hex'), 'at', a.created_at, 'u', p.username)), '[]') from auth.users a left join public.profiles p on p.user_id = a.id),
      'friendships', (select coalesce(jsonb_agg(f), '[]') from public.friendships f), 'blocks', (select coalesce(jsonb_agg(f), '[]') from public.blocks f),
      'feedback', (select coalesce(jsonb_agg(f), '[]') from public.feedback f), 'bad_names', (select coalesce(jsonb_agg(f.username), '[]') from public.bad_names f),
      'site', (select jsonb_build_object('cfg', s.cfg, 'note', s.note) from public.site s where s.id = 1));
  end if;
  select coalesce(jsonb_agg(jsonb_build_array(x.user_id, x.id, x.data, x.updated_at) order by x.user_id, x.id), '[]') into r from (
    select q.*, sum(octet_length(q.data::text)) over (order by q.user_id, q.id) sz, row_number() over (order by q.user_id, q.id) rn from (
      select d.user_id, d.id, d.data, d.updated_at from public.docs d where d.box = 'main' and (d.user_id, d.id) > (u, coalesce(i, '')) order by d.user_id, d.id limit 400) q) x
    where x.sz < 2500000 or x.rn = 1;
  return r;
end $$;
create or replace function public.backup_done(k uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.backup_keys where token = k and user_id = auth.uid();
  if found and public.is_owner() then update public.site set backup_at = now() where id = 1; end if;
end $$;

do $$ declare f text; begin
  foreach f in array array['seen()','site_get()','site_stats()','site_maint(integer)','not_banned()','ban_guard()','bad_name_guard()','admin_find(text)','admin_bans()','admin_ban(uuid,integer)','admin_rename(uuid)','feedback_send(text,text,text)','feedback_list()','feedback_reply(bigint,text)','my_feedback()','my_feedback_seen()','backup_open(text)','backup_page(uuid,uuid,text)','backup_done(uuid)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon, authenticated';
    if f not like '%guard()' then execute 'grant execute on function public.' || f || ' to authenticated'; end if;
  end loop;
  grant execute on function public.site_get() to anon;
end $$;
select 'admin ready' as status;
