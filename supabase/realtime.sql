-- Supabase Postgres 15+. Notify authenticated subscribers of version numbers only.
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime'
    and schemaname='public' and tablename='lexi_versions') then
    alter publication supabase_realtime add table public.lexi_versions (owner, revision);
  end if;
end $$;
