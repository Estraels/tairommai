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

select 'site ready' as status;
