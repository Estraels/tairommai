-- เจ้าของเว็บเข้าด้วยรหัสช่องเดียว: ใช้รหัสผ่านของบัญชีเจ้าของ และนับจำนวนครั้งที่ผิดเหมือนการเข้าปกติ (รันซ้ำได้)
create or replace function public.admin_login(pass text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare u text; n int;
begin
  select min(p.username), count(*) into u, n from public.admins a join public.profiles p on p.user_id = a.user_id;
  if n <> 1 then return jsonb_build_object('error', 'invalid'); end if;
  return public.username_login(u, pass);
end $$;
revoke all on function public.admin_login(text) from public, anon, authenticated;
grant execute on function public.admin_login(text) to anon, authenticated;
