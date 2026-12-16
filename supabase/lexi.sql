-- Each account can read only its own immutable versions. Browser writes
-- go through a compare-and-swap RPC. No privileged key is sent to Lexi.
begin;
create table if not exists public.lexi_versions (
  owner uuid not null references auth.users(id) on delete cascade,
  revision bigint not null check(revision > 0),
  payload jsonb not null check(jsonb_typeof(payload)='object' and payload ? 'decks' and jsonb_typeof(payload->'decks')='array'),
  saved_at timestamptz not null default now(),
  primary key(owner,revision)
);
alter table public.lexi_versions enable row level security;
revoke all on public.lexi_versions from public,anon,authenticated;
grant select on public.lexi_versions to authenticated;
drop policy if exists lexi_read on public.lexi_versions;
create policy lexi_read on public.lexi_versions for select to authenticated using (owner=(select auth.uid()));
create schema if not exists lexi_internal;
revoke all on schema lexi_internal from public,anon,authenticated;
grant usage on schema lexi_internal to authenticated;
create or replace function lexi_internal.save_version(expected bigint, snapshot jsonb)
returns bigint language plpgsql security definer set search_path='' as $$
declare
  who uuid := auth.uid();
  latest bigint;
begin
  if who is null then raise exception 'Authentication required'; end if;
  if expected is null or snapshot is null or snapshot->>'schema' is distinct from '1' or jsonb_array_length(snapshot->'decks')=0 or octet_length(snapshot::text)>8000000 then
    raise exception 'Invalid snapshot';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(who::text,0));
  select coalesce(max(revision),0) into latest from public.lexi_versions where owner=who;
  if latest<>expected then return -1; end if;
  insert into public.lexi_versions(owner,revision,payload) values(who,latest+1,snapshot);
  delete from public.lexi_versions where owner=who and revision<=latest+1-10;
  return latest+1;
end $$;
revoke all on function lexi_internal.save_version(bigint,jsonb) from public,anon,authenticated;
grant execute on function lexi_internal.save_version(bigint,jsonb) to authenticated;
create or replace function public.lexi_save(expected bigint, snapshot jsonb)
returns bigint language sql security invoker set search_path='' as $$
  select lexi_internal.save_version(expected, snapshot)
$$;
revoke all on function public.lexi_save(bigint,jsonb) from public,anon,authenticated;
grant execute on function public.lexi_save(bigint,jsonb) to authenticated;
commit;
