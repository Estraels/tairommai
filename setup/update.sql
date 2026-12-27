-- รวมระบบเพื่อน + แจ้งปัญหา + ดูแลทั้งเว็บ วางไฟล์นี้ไฟล์เดียวพอ รันซ้ำได้ ข้อมูลเดิมไม่หาย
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

select 'all ready' as status;
