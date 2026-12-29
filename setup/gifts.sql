-- ของขวัญจากแอดมิน: เหรียญ โบนัสเวลาโต ปลดล็อกของ เวลาอ่าน (read = ชม.) ความสนิท (bond = ขั้น) เหรียญรางวัล (medal = ลำดับ, 100 = ครบ) (รันซ้ำได้ ข้อมูลไม่หาย)
create table if not exists public.gifts(
  id bigint generated always as identity primary key,
  to_user uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('coin','grow','all','read','bond','medal')),
  n int not null check (n between 1 and 6000),
  msg text not null default '' check (char_length(msg) <= 120),
  got boolean not null default false, at timestamptz not null default now());
alter table public.gifts drop constraint if exists gifts_kind_check;
alter table public.gifts add constraint gifts_kind_check check (kind in ('coin','grow','all','read','bond','medal'));
create index if not exists gifts_to on public.gifts(to_user) where not got;
alter table public.gifts enable row level security;
revoke all on public.gifts from anon, authenticated;

-- name ว่าง = ทุกคน
create or replace function public.admin_gift(name text, k text, n int, m text) returns text
language plpgsql security definer set search_path = '' as $$
declare t uuid; c int;
begin
  if not public.is_owner() then return 'no'; end if;
  if k is null or k not in ('coin','grow','all','read','bond','medal') or n is null or n < 1 or n > 6000 or char_length(coalesce(m, '')) > 120
    or (k = 'read' and n > 5000) or (k = 'bond' and n > 4) or (k = 'medal' and n > 100) then return 'bad'; end if;
  if name is null then
    insert into public.gifts(to_user, kind, n, msg) select id, k, admin_gift.n, btrim(coalesce(m, '')) from auth.users; get diagnostics c = row_count; return c::text;
  end if;
  select user_id into t from public.profiles where username = lower(btrim(name)); if t is null then return 'not_found'; end if;
  insert into public.gifts(to_user, kind, n, msg) values (t, k, n, btrim(coalesce(m, ''))); return '1';
end $$;
-- รับได้ครั้งเดียว ไม่ว่าจะเปิดกี่เครื่อง
-- แอปรุ่นเก่าเรียก gift_take ได้แค่ของชนิดเดิม ของชนิดใหม่จะรอจนแอปอัปเดต
create or replace function public.gift_take() returns jsonb
language sql security definer set search_path = '' as $$
  with g as (update public.gifts set got = true where to_user = auth.uid() and not got and kind in ('coin','grow','all') returning id, kind, n, msg)
  select coalesce(jsonb_agg(jsonb_build_object('k', kind, 'n', n, 'm', msg) order by id), '[]') from g;
$$;
create or replace function public.gift_take2() returns jsonb
language sql security definer set search_path = '' as $$
  with g as (update public.gifts set got = true where to_user = auth.uid() and not got returning id, kind, n, msg)
  select coalesce(jsonb_agg(jsonb_build_object('k', kind, 'n', n, 'm', msg) order by id), '[]') from g;
$$;

-- ค้นหาผู้เล่นจากบางส่วนของ @username เฉพาะเจ้าของเว็บ
create or replace function public.admin_search(q text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when public.is_owner() then coalesce((select jsonb_agg(jsonb_build_object('id', x.user_id, 'u', x.username, 'at', x.created_at, 'ban', x.ban, 'own', x.own) order by x.pos, x.username) from (
    select p.user_id, p.username, a.created_at, case when a.banned_until > now() then a.banned_until end as ban,
      exists (select 1 from public.admins d where d.user_id = p.user_id) as own, strpos(p.username, lower(btrim(q))) as pos
    from public.profiles p join auth.users a on a.id = p.user_id
    where btrim(q) <> '' and strpos(p.username, lower(btrim(q))) > 0 order by pos, p.username limit 8) x), '[]') end;
$$;
revoke all on function public.admin_gift(text, text, int, text), public.gift_take(), public.gift_take2(), public.admin_search(text) from public, anon, authenticated;
grant execute on function public.admin_gift(text, text, int, text), public.gift_take(), public.gift_take2(), public.admin_search(text) to authenticated;
select 'gifts ready' as status;
