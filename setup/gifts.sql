-- ของขวัญจากแอดมิน: เหรียญ โบนัสเวลาโตของต้นไม้ และปลดล็อกของ (รันซ้ำได้ ข้อมูลไม่หาย)
create table if not exists public.gifts(
  id bigint generated always as identity primary key,
  to_user uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('coin','grow','all')),
  n int not null check (n between 1 and 6000),
  msg text not null default '' check (char_length(msg) <= 120),
  got boolean not null default false, at timestamptz not null default now());
create index if not exists gifts_to on public.gifts(to_user) where not got;
alter table public.gifts enable row level security;
revoke all on public.gifts from anon, authenticated;

-- name ว่าง = ทุกคน
create or replace function public.admin_gift(name text, k text, n int, m text) returns text
language plpgsql security definer set search_path = '' as $$
declare t uuid; c int;
begin
  if not public.is_owner() then return 'no'; end if;
  if k is null or k not in ('coin','grow','all') or n is null or n < 1 or n > 6000 or char_length(coalesce(m, '')) > 120 then return 'bad'; end if;
  if name is null then
    insert into public.gifts(to_user, kind, n, msg) select id, k, admin_gift.n, btrim(coalesce(m, '')) from auth.users; get diagnostics c = row_count; return c::text;
  end if;
  select user_id into t from public.profiles where username = lower(btrim(name)); if t is null then return 'not_found'; end if;
  insert into public.gifts(to_user, kind, n, msg) values (t, k, n, btrim(coalesce(m, ''))); return '1';
end $$;
-- รับได้ครั้งเดียว ไม่ว่าจะเปิดกี่เครื่อง
create or replace function public.gift_take() returns jsonb
language sql security definer set search_path = '' as $$
  with g as (update public.gifts set got = true where to_user = auth.uid() and not got returning id, kind, n, msg)
  select coalesce(jsonb_agg(jsonb_build_object('k', kind, 'n', n, 'm', msg) order by id), '[]') from g;
$$;
revoke all on function public.admin_gift(text, text, int, text), public.gift_take() from public, anon, authenticated;
grant execute on function public.admin_gift(text, text, int, text), public.gift_take() to authenticated;
select 'gifts ready' as status;
