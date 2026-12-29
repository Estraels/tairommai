-- สมุดอ่านหนังสือ: วางทั้งไฟล์นี้ใน Supabase > SQL Editor แล้วกด Run (รันซ้ำได้)
create table if not exists public.docs(
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  box text not null default 'main' check (box in ('main','bk')),
  id text not null check (char_length(id) between 1 and 80),
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, box, id),
  constraint docs_size check (octet_length(data::text) <= case when box = 'bk' then 1500000 else 200000 end)
);
create table if not exists public.admins(user_id uuid primary key references auth.users(id) on delete cascade);

alter table public.docs enable row level security;
alter table public.admins enable row level security;

drop policy if exists "own docs" on public.docs;
create policy "own docs" on public.docs for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "see own admin" on public.admins;
create policy "see own admin" on public.admins for select to authenticated using ((select auth.uid()) = user_id);

revoke all on public.docs, public.admins from anon, authenticated;
grant select, insert, update, delete on public.docs to authenticated;
grant select on public.admins to authenticated;

-- จำกัดจำนวนต่อคน กันพื้นที่เต็มเพราะบัญชีเดียว
create or replace function public.docs_guard() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.updated_at := clock_timestamp();
  if tg_op = 'INSERT' and (select count(*) from public.docs d where d.user_id = new.user_id and d.box = new.box) >= (case when new.box = 'bk' then 6 else 8000 end) then
    raise exception 'quota_exceeded';
  end if;
  -- รวมไม่เกิน 30 MB ต่อบัญชี กันคนเดียวทำฐานข้อมูลเต็ม เช็กเฉพาะรายการใหญ่กว่า 2 KB ให้การบันทึกปกติไม่ช้า
  if new.box = 'main' and pg_catalog.pg_column_size(new.data) > 2000
     and (select coalesce(sum(pg_catalog.pg_column_size(d.data)), 0) from public.docs d where d.user_id = new.user_id and d.box = 'main' and d.id <> new.id) + pg_catalog.pg_column_size(new.data) > 30000000 then
    raise exception 'quota_exceeded';
  end if;
  return new;
end $$;
revoke all on function public.docs_guard() from public, anon, authenticated;
drop trigger if exists docs_guard on public.docs;
create trigger docs_guard before insert or update on public.docs for each row execute function public.docs_guard();

-- ผู้ใช้ลบบัญชีตัวเอง ข้อมูลทั้งหมดหายตามไปด้วย
-- บัญชีที่ถูกระงับลบตัวเองไม่ได้ ไม่งั้นลบแล้วสมัครใหม่ด้วย Google เดิมเพื่อหนีการระงับได้
create or replace function public.delete_me() returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.not_banned() then raise exception 'user_banned'; end if;
  delete from auth.users where id = auth.uid();
end $$;
revoke all on function public.delete_me() from public, anon;
grant execute on function public.delete_me() to authenticated;

-- ตั้งตัวเองเป็นแอดมิน: สมัครในเว็บก่อน แล้วเปลี่ยนอีเมลข้างล่าง ลบเครื่องหมาย -- ออก แล้วรันแค่บรรทัดนั้น
-- insert into public.admins(user_id) select id from auth.users where email = 'อีเมลของน้อง' on conflict do nothing;
