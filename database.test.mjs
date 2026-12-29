import { PGlite } from "@electric-sql/pglite";
import assert from "node:assert/strict";
import fs from "node:fs";
const db = new PGlite();
import { snapshotBytes } from "./capacity.ts";
const sample = {
  unicode: '繁體：,"a',
  values: [0.00000012, 1e21, true, null, { text: "🙂" }],
};
assert.equal(
  snapshotBytes(sample),
  (
    await db.query("select octet_length($1::jsonb::text) as bytes", [
      JSON.stringify(sample),
    ])
  ).rows[0].bytes,
);
const me = "00000000-0000-4000-8000-000000000001",
  other = "00000000-0000-4000-8000-000000000002";
await db.exec(`create role anon; create role authenticated; create schema auth;
create table auth.users(id uuid primary key); insert into auth.users values ('${me}'),('${other}');
create function auth.uid() returns uuid language sql as $$ select current_setting('test.uid')::uuid $$;
grant usage on schema auth to authenticated`);
const migration = fs.readFileSync("supabase/lexi.sql", "utf8");
await db.exec(migration);
await db.exec(migration);
await db.exec("create publication supabase_realtime");
const realtime = fs.readFileSync("supabase/realtime.sql", "utf8");
await db.exec(realtime);
await db.exec(realtime);
assert.equal(
  (
    await db.query(
      "select attnames::text as names from pg_publication_tables where pubname='supabase_realtime'",
    )
  ).rows[0].names,
  "{owner,revision}",
);
const save = async (expected) =>
  (
    await db.query(
      'select public.lexi_save($1,\'{"schema":1,"decks":[{}]}\') as r',
      [expected],
    )
  ).rows[0].r;
await db.exec(`set role anon; set test.uid='${me}'`);
await assert.rejects(save(0), /permission denied/);
await db.exec("set role authenticated");
for (let i = 0; i < 12; i++) assert.equal(Number(await save(i)), i + 1);
assert.equal(Number(await save(0)), -1);
assert.equal(
  (await db.query("select revision from lexi_versions")).rows.length,
  10,
);
await assert.rejects(db.exec("delete from lexi_versions"), /permission denied/);
await db.exec(`set test.uid='${other}'`);
assert.equal(
  (await db.query("select revision from lexi_versions")).rows.length,
  0,
);
assert.equal(Number(await save(0)), 1);
await db.close();
console.log("PASS PostgreSQL: RLS, anonymous denial, CAS, retention");
