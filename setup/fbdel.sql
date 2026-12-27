-- แอดมินลบข้อความจากผู้ใช้: n = ทีละข้อความ, null = ที่จัดการแล้วทั้งหมด (รันซ้ำได้)
create or replace function public.feedback_del(n bigint) returns int
language plpgsql security definer set search_path = '' as $$
declare c int;
begin
  if not public.is_owner() then return -1; end if;
  delete from public.feedback where kind <> 'note' and case when n is null then done else id = n end;
  get diagnostics c = row_count; return c;
end $$;
revoke all on function public.feedback_del(bigint) from public, anon, authenticated;
grant execute on function public.feedback_del(bigint) to authenticated;
