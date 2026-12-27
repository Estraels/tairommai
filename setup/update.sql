-- รวมระบบเพื่อน + แจ้งปัญหา + ดูแลทั้งเว็บ + แอดมินครบชุด รันซ้ำได้ ข้อมูลเดิมไม่หาย (รันบนเว็บจริงแล้ว 28 ธ.ค. 2569)
-- ใต้ร่มไม้: ระบบเพื่อน วางทั้งไฟล์ใน Supabase > SQL Editor แล้วกด Run (รันซ้ำได้)
-- ต้องรัน username.sql มาก่อนแล้ว

-- การ์ดที่เพื่อนเห็น เจ้าของเขียนเอง ไม่มีชื่อวิชา แผน Recap หรืออีเมล
create table if not exists public.cards(
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null default '{}',
  photo text,
  read_at timestamptz, beat timestamptz,
  updated_at timestamptz not null default now(),
  constraint cards_size check (octet_length(data::text) <= 24000),
  constraint cards_photo check (photo is null or (octet_length(photo) <= 70000 and photo ~ '^data:image/jpeg;base64,[A-Za-z0-9+/=]+$'))
);
create table if not exists public.friendships(
  a uuid not null references auth.users(id) on delete cascade,
  b uuid not null references auth.users(id) on delete cascade,
  ok boolean not null default false,
  by_user uuid not null,
  at timestamptz not null default now(),
  primary key (a, b), check (a < b)
);
create index if not exists friendships_b on public.friendships(b);
create table if not exists public.blocks(
  blocker uuid not null references auth.users(id) on delete cascade,
  blocked uuid not null references auth.users(id) on delete cascade,
  at timestamptz not null default now(), primary key (blocker, blocked)
);
create table if not exists public.cheers(
  from_user uuid not null references auth.users(id) on delete cascade,
  to_user uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('heart', 'water')),
  day date not null, at timestamptz not null default now(), seen boolean not null default false,
  primary key (to_user, from_user, kind, day)
);

alter table public.cards enable row level security;
alter table public.friendships enable row level security;
alter table public.blocks enable row level security;
alter table public.cheers enable row level security;
revoke all on public.cards, public.friendships, public.blocks, public.cheers from anon, authenticated;
-- อ่านและเขียนผ่านฟังก์ชันข้างล่างเท่านั้น

create or replace function public.fr_ok(x uuid, y uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.friendships f where f.a = least(x, y) and f.b = greatest(x, y) and f.ok);
$$;

create or replace function public.card_save(d jsonb, p text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not_signed_in'; end if;
  insert into public.cards(user_id, data, photo) values (me, coalesce(d, '{}'), p)
    on conflict (user_id) do update set data = excluded.data, photo = excluded.photo, updated_at = now();
end $$;

-- sec = อ่านมาแล้วกี่วินาที, null = หยุดหรือไม่ให้เห็น, keep = เหลืออีกกี่วินาทีจะครบรอบ (จอดับก็ยังขึ้นว่าอ่านอยู่)
create or replace function public.card_reading(sec integer, keep integer default 0) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.cards set read_at = case when sec is null then null else now() - make_interval(secs => least(greatest(sec, 0), 86400)) end,
    beat = case when sec is null then null else now() + make_interval(secs => least(greatest(coalesce(keep, 0), 0), 7200)) end where user_id = auth.uid();
end $$;

create or replace function public.friend_request(name text) returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); t uuid; r public.friendships;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if not exists(select 1 from public.profiles where user_id = me) then return 'need_username'; end if;
  select user_id into t from public.profiles where username = lower(btrim(name));
  if t = me then return 'self'; end if;
  if t is null or exists(select 1 from public.blocks where blocker = t and blocked = me) then return 'not_found'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('fr:' || me));
  delete from public.blocks where blocker = me and blocked = t;
  select * into r from public.friendships where a = least(me, t) and b = greatest(me, t);
  if found then
    if r.ok then return 'already'; end if;
    if r.by_user = me then return 'sent'; end if;
    update public.friendships set ok = true, at = now() where a = r.a and b = r.b; return 'accepted';
  end if;
  if (select count(*) from public.friendships where (a = me or b = me) and ok) >= 100
     or (select count(*) from public.friendships where by_user = me and not ok) >= 30 then return 'limit'; end if;
  insert into public.friendships(a, b, by_user) values (least(me, t), greatest(me, t), me) on conflict do nothing;
  return 'sent';
end $$;

create or replace function public.friend_answer(who uuid, yes boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if yes then update public.friendships set ok = true, at = now() where a = least(me, who) and b = greatest(me, who) and not ok and by_user = who;
  else delete from public.friendships where a = least(me, who) and b = greatest(me, who) and not ok and by_user = who; end if;
end $$;

create or replace function public.friend_remove(who uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.friendships where a = least(auth.uid(), who) and b = greatest(auth.uid(), who);
  delete from public.cheers where (from_user = auth.uid() and to_user = who) or (from_user = who and to_user = auth.uid());
end $$;

create or replace function public.friend_block(who uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  -- บล็อกได้เฉพาะคนที่เป็นเพื่อนหรือเคยขอเป็นเพื่อน
  if me is null or not exists(select 1 from public.friendships where a = least(me, who) and b = greatest(me, who)) then return; end if;
  insert into public.blocks(blocker, blocked) values (me, who) on conflict do nothing;
  perform public.friend_remove(who);
end $$;

create or replace function public.friend_unblock(who uuid) returns void
language sql security definer set search_path = '' as $$
  delete from public.blocks where blocker = auth.uid() and blocked = who;
$$;

create or replace function public.friend_list() returns jsonb
language sql stable security definer set search_path = '' as $$
  with me as (select auth.uid() id),
  r as (select f.ok, f.by_user, case when f.a = me.id then f.b else f.a end uid from public.friendships f, me where f.a = me.id or f.b = me.id)
  select jsonb_build_object(
    'friends', coalesce((select jsonb_agg(jsonb_build_object('id', r.uid, 'u', p.username, 'n', c.data->'n', 'av', c.data->'av', 'pv', case when c.photo is null then null else c.updated_at end,
        's', c.data->'st', 'sec', case when c.beat > now() - interval '150 seconds' then floor(extract(epoch from now() - c.read_at)) end,
        'sent', (select coalesce(jsonb_agg(h.kind), '[]') from public.cheers h, me where h.from_user = me.id and h.to_user = r.uid and h.day = (now() at time zone 'Asia/Bangkok')::date)))
      from r join public.profiles p on p.user_id = r.uid left join public.cards c on c.user_id = r.uid where r.ok), '[]'),
    'in', coalesce((select jsonb_agg(jsonb_build_object('id', r.uid, 'u', p.username, 'n', c.data->'n')) from r join public.profiles p on p.user_id = r.uid left join public.cards c on c.user_id = r.uid, me where not r.ok and r.by_user <> me.id), '[]'),
    'out', coalesce((select jsonb_agg(jsonb_build_object('id', r.uid, 'u', p.username)) from r join public.profiles p on p.user_id = r.uid, me where not r.ok and r.by_user = me.id), '[]'),
    'blocked', coalesce((select jsonb_agg(jsonb_build_object('id', b.blocked, 'u', p.username)) from public.blocks b join public.profiles p on p.user_id = b.blocked, me where b.blocker = me.id), '[]'),
    'cheers', coalesce((select jsonb_agg(jsonb_build_object('u', p.username, 'n', c.data->'n', 'k', h.kind, 'd', h.day)) from public.cheers h join public.profiles p on p.user_id = h.from_user left join public.cards c on c.user_id = h.from_user, me where h.to_user = me.id and not h.seen), '[]'));
$$;

create or replace function public.friend_card(who uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('data', c.data, 'photo', c.photo, 'at', c.updated_at) from public.cards c where c.user_id = who and public.fr_ok(auth.uid(), who);
$$;

create or replace function public.cheer(who uuid, k text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if not public.fr_ok(auth.uid(), who) then return 'no'; end if;
  insert into public.cheers(from_user, to_user, kind, day) values (auth.uid(), who, k, (now() at time zone 'Asia/Bangkok')::date) on conflict do nothing;
  if not found then return 'done'; end if;
  delete from public.cheers where to_user = who and at < now() - interval '30 days';
  return 'ok';
end $$;

create or replace function public.cheers_seen() returns void
language sql security definer set search_path = '' as $$ update public.cheers set seen = true where to_user = auth.uid() and not seen; $$;

do $$ declare f text; begin
  foreach f in array array['fr_ok(uuid,uuid)','card_save(jsonb,text)','card_reading(integer,integer)','friend_request(text)','friend_answer(uuid,boolean)','friend_remove(uuid)','friend_block(uuid)','friend_unblock(uuid)','friend_list()','friend_card(uuid)','cheer(uuid,text)','cheers_seen()'] loop
    execute 'revoke all on function public.' || f || ' from public, anon, authenticated';
    if f not like 'fr_ok%' then execute 'grant execute on function public.' || f || ' to authenticated'; end if;
  end loop;
end $$;

-- แจ้งปัญหา / เสนอไอเดีย: ผู้ใช้ส่งได้ เจ้าของเว็บเท่านั้นที่อ่านได้ (รันซ้ำได้ ข้อมูลไม่หาย)
create table if not exists public.feedback(
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('bug','idea')),
  msg text not null check (char_length(msg) between 3 and 1000),
  info text not null default '' check (char_length(info) <= 80),
  done boolean not null default false,
  at timestamptz not null default now());
create index if not exists feedback_user on public.feedback(user_id, at);
alter table public.feedback enable row level security;
revoke all on public.feedback from anon, authenticated;

create or replace function public.feedback_send(k text, m text, i text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return 'no'; end if;
  perform pg_advisory_xact_lock(hashtext('fb' || auth.uid()::text));
  if (select count(*) from public.feedback where user_id = auth.uid() and at > now() - interval '1 day') >= 5 then return 'limit'; end if;
  insert into public.feedback(user_id, kind, msg, info) values (auth.uid(), k, btrim(m), left(coalesce(i, ''), 80));
  return 'ok';
end $$;

create or replace function public.feedback_list() returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when exists (select 1 from public.admins where user_id = auth.uid()) then
    coalesce((select jsonb_agg(x) from (select f.id, f.kind, f.msg, f.info, f.done, f.at, p.username u from public.feedback f
      left join public.profiles p on p.user_id = f.user_id order by f.done, f.at desc limit 100) x), '[]') end;
$$;

create or replace function public.feedback_done(n bigint, yes boolean) returns void
language sql security definer set search_path = '' as $$
  update public.feedback set done = yes where id = n and exists (select 1 from public.admins where user_id = auth.uid());
$$;

do $$ declare f text; begin
  foreach f in array array['feedback_send(text,text,text)','feedback_list()','feedback_done(bigint,boolean)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon, authenticated';
    execute 'grant execute on function public.' || f || ' to authenticated';
  end loop;
end $$;

-- ดูแลทั้งเว็บ: ค่าของระบบ ประกาศ และตัวเลขรวม (รันซ้ำได้ ข้อมูลไม่หาย)
create table if not exists public.site(
  id int primary key default 1 check (id = 1),
  cfg jsonb not null default '{}',
  note jsonb,
  updated_at timestamptz not null default now());
insert into public.site(id) values (1) on conflict do nothing;
alter table public.site enable row level security;
revoke all on public.site from anon, authenticated;

create or replace function public.is_owner() returns boolean
language sql stable security definer set search_path = '' as $$ select exists (select 1 from public.admins where user_id = auth.uid()); $$;

create or replace function public.site_get() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('cfg', s.cfg, 'note', case when s.note->>'until' is null or (s.note->>'until')::timestamptz > now() then s.note end) from public.site s where s.id = 1;
$$;

-- รับเฉพาะค่าที่รู้จัก และอยู่ในช่วงที่กำหนด
create or replace function public.site_cfg(c jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare lim constant jsonb := '{"coin":[5,240],"price":[25,400],"tree":[1,100],"water":[0,60],"fert":[0,60],"sunb":[0,60],"rain":[0,120],"exd":[1,90],"exm":[15,600]}'; k text; v jsonb;
begin
  if not public.is_owner() then return 'no'; end if;
  if c is null or jsonb_typeof(c) <> 'object' then return 'bad'; end if;
  for k, v in select * from jsonb_each(c) loop
    if not lim ? k or jsonb_typeof(v) <> 'number' then return 'bad'; end if;
    if v::text::numeric <> trunc(v::text::numeric) or v::text::numeric < (lim->k->>0)::int or v::text::numeric > (lim->k->>1)::int then return 'bad'; end if;
  end loop;
  update public.site set cfg = c, updated_at = now() where id = 1;
  return 'ok';
end $$;

-- days: ขึ้นกี่วัน, null = จนกว่าจะเอาลง / t ว่าง = เอาประกาศลง
create or replace function public.site_note(t text, days int) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_owner() then return 'no'; end if;
  if char_length(btrim(coalesce(t, ''))) = 0 then update public.site set note = null, updated_at = now() where id = 1; return 'ok'; end if;
  if char_length(t) > 200 or days < 1 or days > 60 then return 'bad'; end if;
  update public.site set updated_at = now(), note = jsonb_build_object('id', floor(extract(epoch from clock_timestamp()) * 1000)::bigint::text, 't', btrim(t), 'until', now() + make_interval(days => days)) where id = 1;
  return 'ok';
end $$;

-- ตัวเลขรวมเท่านั้น ไม่มีชื่อหรือเนื้อหาของใคร
create or replace function public.site_stats() returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when public.is_owner() then (
    with d as (select date_trunc('day', now() at time zone 'Asia/Bangkok') at time zone 'Asia/Bangkok' t0)
    select jsonb_build_object(
      'users', (select count(*) from auth.users),
      'new7', (select count(*) from auth.users where created_at >= d.t0 - interval '6 days'),
      'today', (select count(distinct user_id) from public.docs where updated_at >= d.t0),
      'week', (select count(distinct user_id) from public.docs where updated_at >= d.t0 - interval '6 days'),
      'named', (select count(*) from public.profiles where username is not null),
      'pairs', (select count(*) from public.friendships where ok),
      'db', pg_database_size(current_database())) from d) end;
$$;

do $$ declare f text; begin
  foreach f in array array['is_owner()','site_get()','site_cfg(jsonb)','site_note(text,integer)','site_stats()'] loop
    execute 'revoke all on function public.' || f || ' from public, anon, authenticated';
    if f <> 'is_owner()' then execute 'grant execute on function public.' || f || ' to authenticated'; end if;
  end loop;
  grant execute on function public.site_get() to anon;
end $$;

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
select 'all ready' as status;
