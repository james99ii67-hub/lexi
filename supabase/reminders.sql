-- Lexi 3.6.1. Only the authenticated Edge Function handles browser subscriptions.
create extension if not exists pg_cron;
create extension if not exists pg_net;
create table public.lexi_reminders(
  endpoint text primary key check(length(endpoint) between 25 and 2048),
  owner uuid not null references auth.users(id) on delete cascade,
  subscription jsonb not null,
  deck text not null,
  minute int not null check(minute between 0 and 1439),
  enabled boolean not null default true,
  handled date,
  tested timestamptz
);
alter table public.lexi_reminders enable row level security;
revoke all on public.lexi_reminders from public, anon, authenticated;
grant select,insert,update,delete on public.lexi_reminders to service_role;
grant select on public.lexi_versions to service_role;

do $$begin
 perform vault.create_secret(gen_random_uuid()::text||gen_random_uuid()::text,'lexi_reminder_cron');
end$$;

-- Generate VAPID once in the function. Store the private part only in Vault.
create function public.lexi_reminder_keys(candidate jsonb, scheduler text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 if scheduler is not null and not exists(select 1 from vault.decrypted_secrets where name='lexi_reminder_cron' and decrypted_secret=scheduler) then
   raise exception 'Not authorized';
 end if;
 perform pg_advisory_xact_lock(hashtext('lexi-vapid'));
 select decrypted_secret::jsonb into result from vault.decrypted_secrets where name='lexi_vapid';
 if result is null and candidate is not null then
   perform vault.create_secret(candidate::text,'lexi_vapid');
   result:=candidate;
 end if;
 return result;
end$$;

create function public.lexi_claim_reminders()
returns setof public.lexi_reminders language sql security invoker set search_path='' as $$
 with clock as (select now() at time zone 'Asia/Taipei' as t)
 update public.lexi_reminders r set handled=clock.t::date from clock
 where enabled and handled is distinct from clock.t::date and
 clock.t::time >= make_time(minute/60,minute%60,0) and
 clock.t < clock.t::date+make_time(minute/60,minute%60,0)+interval '5 minutes'
 returning r.*;
$$;
revoke all on function public.lexi_reminder_keys(jsonb,text), public.lexi_claim_reminders() from public,anon,authenticated;
grant execute on function public.lexi_reminder_keys(jsonb,text), public.lexi_claim_reminders() to service_role;

create function lexi_internal.reminder_tick(probe boolean default false) returns bigint
language plpgsql security invoker set search_path='' as $$
declare t timestamp:=now() at time zone 'Asia/Taipei';
begin
 if not probe and not exists(select 1 from public.lexi_reminders where enabled and handled is distinct from t::date
   and t::time >= make_time(minute/60,minute%60,0)
   and t<t::date+make_time(minute/60,minute%60,0)+interval '5 minutes') then return null; end if;
 return net.http_post(url:='https://oicgzwypzzskghjhedco.supabase.co/functions/v1/lexi-reminders',
 headers:=jsonb_build_object('Content-Type','application/json','x-lexi-scheduler',(select decrypted_secret from vault.decrypted_secrets where name='lexi_reminder_cron')),
 body:=jsonb_build_object('action',case when probe then 'probe' else 'dispatch' end),timeout_milliseconds:=20000);
end$$;
revoke all on function lexi_internal.reminder_tick(boolean) from public,anon,authenticated;
select cron.schedule('lexi-taipei-reminders','* * * * *','select lexi_internal.reminder_tick()');
