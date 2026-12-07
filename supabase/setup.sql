-- Companion table preserves existing tasks schema and existing RLS policies.
create table public.planner_records(user_id uuid not null references auth.users on delete cascade,id text not null,rev bigint not null,body jsonb,op uuid not null,primary key(user_id,id));
alter table public.planner_records enable row level security;
create policy own_read on public.planner_records for select to authenticated using(user_id=auth.uid());
revoke all on public.planner_records from anon,authenticated;
grant select on public.planner_records to authenticated;
create function public.planner_write(task_id text, expected bigint,payload jsonb,operation uuid,account uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare r public.planner_records;
begin
if auth.uid() is null or auth.uid()<>account then raise exception 'account changed'; end if;
if expected=0 then
 insert into public.planner_records values(auth.uid(),task_id,1,payload,operation) on conflict do nothing;
else
 update public.planner_records set rev=rev+1,body=payload,op=operation where user_id=auth.uid() and id=task_id and rev=expected;
end if;
select * into strict r from public.planner_records where user_id=auth.uid() and id=task_id;
return to_jsonb(r);
end $$;
revoke all on function public.planner_write(text,bigint,jsonb,uuid,uuid) from public,anon;
grant execute on function public.planner_write(text,bigint,jsonb,uuid,uuid) to authenticated;
create table public.planner_devices(id uuid primary key, user_id uuid not null default auth.uid() references auth.users on delete cascade, subscription jsonb not null, zone text not null, morning time, evening time);
alter table public.planner_devices enable row level security;
create policy own_device on public.planner_devices for all to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());
revoke all on public.planner_devices from anon;
grant select,insert,update,delete on public.planner_devices to authenticated;
create table public.planner_deliveries(device uuid references public.planner_devices on delete cascade,event text,primary key(device,event));
alter table public.planner_deliveries enable row level security;
revoke all on public.planner_deliveries from anon,authenticated;
create function public.planner_due() returns table(device uuid, subscription jsonb,event text) language sql set search_path='' as $$
with clocks as (select d.*, date_trunc('minute',now() at time zone z.name) as localtime_now from public.planner_devices d join pg_catalog.pg_timezone_names z on z.name=d.zone)
select c.id,c.subscription,e.event from clocks c cross join lateral (
select 'task/'||t.id||'/'||(t.body->>'date')||'/'||(t.body->>'time') as event from public.planner_records t where t.user_id=c.user_id and t.body->>'done'='false' and t.body->>'date'=to_char(c.localtime_now,'YYYY-MM-DD') and t.body->>'time'=to_char(c.localtime_now,'HH24:MI')
union all select 'daily/'||c.localtime_now::text where c.localtime_now::time in(c.morning,c.evening)
) e where not exists(select 1 from public.planner_deliveries l where l.device=c.id and l.event=e.event);
$$;
revoke all on function public.planner_due() from public,anon,authenticated;
grant execute on function public.planner_due() to service_role;
grant select,insert,delete on public.planner_deliveries,public.planner_devices to service_role;
grant select on public.planner_records to service_role;
