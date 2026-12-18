import { pending, allowed } from "./supabase/functions/lexi-reminders/tasks.ts";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import vm from "node:vm";
const now = Date.parse("2026-02-04T20:00:00+08:00");
const deck = {
  words: ["a", "b", "c", "d"].map((id) => ({ id })),
  cards: {
    a: { due: new Date(now + 1000).toISOString() },
    b: { due: new Date(now).toISOString() },
  },
  logs: [
    {
      id: "a",
      log: { state: 0, review: new Date(now - 60_000).toISOString() },
    },
  ],
  settings: { limit: 2 },
  holds: { d: "pause" },
};
assert.deepEqual(pending(deck, now), { day: "2026-02-04", due: 1, fresh: 1 });
deck.holds.b = "2026-02-04";
deck.settings.limit = 1;
assert.equal(pending(deck, now), null);
assert.deepEqual(pending(deck, now + 4 * 3600000), {
  day: "2026-02-05",
  due: 2,
  fresh: 1,
});
assert(allowed("https://web.push.apple.com/x"));
assert(!allowed("https://web.push.apple.com.invalid/x"));
const db = new PGlite();
const sql = fs.readFileSync("supabase/reminders.sql", "utf8");
await db.exec(
  "create schema auth;create table auth.users(id uuid primary key);insert into auth.users values('00000000-0000-4000-8000-000000000001');" +
    sql.slice(sql.indexOf("create table"), sql.indexOf("alter table")) +
    sql.slice(
      sql.indexOf("create function public.lexi_claim"),
      sql.indexOf("revoke all on function"),
    ),
);
await db.exec(
  "insert into lexi_reminders(endpoint,owner,subscription,deck,minute) values ('https://web.push.apple.com/mock','00000000-0000-4000-8000-000000000001','{}','test',0)",
);
const claim = () => db.query("select * from lexi_claim_reminders()");
await db.exec(
  "update lexi_reminders set minute=(extract(hour from now() at time zone 'Asia/Taipei')::int*60+extract(minute from now() at time zone 'Asia/Taipei')::int)",
);
assert.equal((await claim()).rows.length, 1);
assert.equal((await claim()).rows.length, 0);
await db.close();
const events = {};
let shown, opened;
const self = {
  registration: {
    scope: "https://example.org/lexi/",
    showNotification: async (title, options) => {
      shown = options;
    },
  },
  addEventListener: (name, fn) => (events[name] = fn),
};
vm.runInNewContext(fs.readFileSync("dist/sw.js", "utf8"), {
  self,
  URL,
  clients: {
    matchAll: async () => [],
    openWindow: async (url) => (opened = url),
  },
});
async function fire(event, attrs) {
  let task;
  events[event]({ ...attrs, waitUntil: (p) => (task = p) });
  await task;
}
await fire("push", {
  data: { json: () => ({ due: 2, fresh: 5, day: "2026-02-04" }) },
});
assert.match(shown.body, /2 個.*5 個/);
await fire("notificationclick", { notification: { close() {} } });
assert.equal(opened, self.registration.scope);
console.log(
  "PASS Taipei completion, SQL duplicate prevention, service worker display and app launch",
);
