-- คนออนไลน์: เพื่อนเห็นจุดเขียว คนอื่นเห็นแค่จำนวนรวม (รันซ้ำได้ ข้อมูลไม่หาย)
create table if not exists public.online(user_id uuid primary key references auth.users(id) on delete cascade, at timestamptz not null default now(), hide boolean not null default false);
create index if not exists online_at on public.online(at);
alter table public.online enable row level security;
revoke all on public.online from anon, authenticated;

alter table public.online add column if not exists pub boolean not null default false;
drop function if exists public.ping(boolean);
-- h = ซ่อนจากเพื่อน, p = ยอมให้คนที่ไม่ใช่เพื่อนเห็นชื่อ
create or replace function public.ping(h boolean, p boolean default false) returns int
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public.not_banned() then return null; end if;
  insert into public.online(user_id, at, hide, pub) values (auth.uid(), now(), coalesce(h, false), coalesce(p, false)) on conflict (user_id) do update set at = now(), hide = excluded.hide, pub = excluded.pub;
  return (select count(*) from public.online where at > now() - interval '130 seconds');
end $$;

-- รายชื่อคนออนไลน์: เฉพาะคนที่ยอมให้เห็น กับเพื่อน ไม่มีรูปถ่าย สถิติ หรือสวน และไม่เห็นคนที่บล็อกกัน
create or replace function public.online_list() returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when auth.uid() is not null then jsonb_build_object(
    'n', (select count(*) from public.online where at > now() - interval '130 seconds'),
    'l', coalesce((select jsonb_agg(x) from (
      select p.username u, c.data->'n' n, case when c.data->>'av' = 'x' then null else c.data->'av' end av, coalesce(c.beat > now() - interval '150 seconds', false) r, public.fr_ok(auth.uid(), o.user_id) f
      from public.online o join public.profiles p on p.user_id = o.user_id left join public.cards c on c.user_id = o.user_id
      where o.at > now() - interval '130 seconds' and o.user_id <> auth.uid() and not o.hide and (o.pub or public.fr_ok(auth.uid(), o.user_id))
        and not exists (select 1 from public.blocks b where (b.blocker = auth.uid() and b.blocked = o.user_id) or (b.blocker = o.user_id and b.blocked = auth.uid()))
      order by 5 desc, 4 desc, o.at desc limit 60) x), '[]')) end;
$$;

create or replace function public.friend_list() returns jsonb
language sql stable security definer set search_path = '' as $$
  with me as (select auth.uid() id),
  r as (select f.ok, f.by_user, case when f.a = me.id then f.b else f.a end uid from public.friendships f, me where f.a = me.id or f.b = me.id)
  select jsonb_build_object(
    'friends', coalesce((select jsonb_agg(jsonb_build_object('id', r.uid, 'u', p.username, 'n', c.data->'n', 'av', c.data->'av', 'pv', case when c.photo is null then null else c.updated_at end,
        's', c.data->'st', 'sec', case when c.beat > now() - interval '150 seconds' then floor(extract(epoch from now() - c.read_at)) end,
        'x', c.data->'sx',
        'on', exists(select 1 from public.online o where o.user_id = r.uid and not o.hide and o.at > now() - interval '130 seconds'),
        'sent', (select coalesce(jsonb_agg(h.kind), '[]') from public.cheers h, me where h.from_user = me.id and h.to_user = r.uid and h.day = (now() at time zone 'Asia/Bangkok')::date)))
      from r join public.profiles p on p.user_id = r.uid left join public.cards c on c.user_id = r.uid where r.ok), '[]'),
    'in', coalesce((select jsonb_agg(jsonb_build_object('id', r.uid, 'u', p.username, 'n', c.data->'n')) from r join public.profiles p on p.user_id = r.uid left join public.cards c on c.user_id = r.uid, me where not r.ok and r.by_user <> me.id), '[]'),
    'out', coalesce((select jsonb_agg(jsonb_build_object('id', r.uid, 'u', p.username)) from r join public.profiles p on p.user_id = r.uid, me where not r.ok and r.by_user = me.id), '[]'),
    'blocked', coalesce((select jsonb_agg(jsonb_build_object('id', b.blocked, 'u', p.username)) from public.blocks b join public.profiles p on p.user_id = b.blocked, me where b.blocker = me.id), '[]'),
    'cheers', coalesce((select jsonb_agg(jsonb_build_object('u', p.username, 'n', c.data->'n', 'k', h.kind, 'd', h.day)) from public.cheers h join public.profiles p on p.user_id = h.from_user left join public.cards c on c.user_id = h.from_user, me where h.to_user = me.id and not h.seen), '[]'));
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
      'on', (select count(*) from public.online where at > now() - interval '130 seconds'),
      'named', (select count(*) from public.profiles),
      'pairs', (select count(*) from public.friendships where ok),
      'db', pg_database_size(current_database()),
      'bk', (select backup_at from public.site where id = 1),
      'days', (select jsonb_agg(jsonb_build_object('d', x::date, 'n', (select count(*) from public.visits v where v.day = x::date),
          'j', (select count(*) from auth.users u where (u.created_at at time zone 'Asia/Bangkok')::date = x::date)) order by x)
        from generate_series(d.t - 13, d.t, interval '1 day') x)) from d) end;
$$;

revoke all on function public.ping(boolean, boolean), public.online_list(), public.friend_list(), public.site_stats() from public, anon, authenticated;
grant execute on function public.ping(boolean, boolean), public.online_list(), public.friend_list(), public.site_stats() to authenticated;
select 'online ready' as status;
