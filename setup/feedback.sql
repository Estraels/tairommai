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

select 'feedback ready' as status;
