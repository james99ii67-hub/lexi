import { fsrs, createEmptyCard } from "ts-fsrs";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const url = "http://127.0.0.1:4173/cloud-dist/";
const browser = await chromium.launch({
  executablePath: process.env.LEXI_CHROMIUM ?? "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
const user = {
  id: "00000000-0000-4000-8000-000000000001",
  email: "reader@example.com",
  aud: "authenticated",
  app_metadata: {},
  user_metadata: {},
};
const versions = new Map();
let revision = 0,
  payload,
  casRace = false;
const session = {
  access_token: "mock.session.token",
  refresh_token: "test",
  expires_in: 3600,
  expires_at: Math.floor(Date.now() / 1000) + 3600,
  token_type: "bearer",
  user,
};
let reminder;
async function device() {
  const c = await browser.newContext({ viewport: { width: 375, height: 812 } });
  await c.addInitScript(() => {
    let sub = null;
    Object.defineProperty(Notification, "permission", { get: () => "granted" });
    PushManager.prototype.getSubscription = async () => sub;
    PushManager.prototype.subscribe = async (options) => {
      if (
        options.applicationServerKey.length !== 65 ||
        !options.userVisibleOnly
      )
        throw Error("invalid options");
      sub = {
        endpoint: "https://web.push.apple.com/mock",
        toJSON() {
          return { endpoint: this.endpoint };
        },
        async unsubscribe() {
          sub = null;
          return true;
        },
      };
      return sub;
    };
  });
  let notify;
  await c.routeWebSocket("wss://lexitest.supabase.co/**", (socket) => {
    socket.onMessage((message) => {
      const [join, ref, topic, event, body] = JSON.parse(message);
      const send = (name, data, reply = null) =>
        socket.send(JSON.stringify([join, reply, topic, name, data]));
      const response = {};
      if (event === "phx_join") {
        const [filter] = body.config.postgres_changes;
        assert.equal(filter.filter, "owner=eq." + user.id);
        assert.equal(filter.table, "lexi_versions");
        response.postgres_changes = [{ ...filter, id: 42 }];
        notify = () =>
          send("postgres_changes", {
            ids: [42],
            data: {
              type: "INSERT",
              schema: "public",
              table: "lexi_versions",
              columns: [],
              record: { owner: user.id, revision },
            },
          });
      }
      send("phx_reply", { status: "ok", response }, ref);
    });
  });
  const p = await c.newPage();
  p.setDefaultTimeout(9000);
  p.on("pageerror", (e) => console.log(e.message));
  await c.route("https://lexitest.supabase.co/**", async (route) => {
    const req = route.request(),
      target = new URL(req.url());
    let json = {};
    const path = target.pathname;
    if (path === "/auth/v1/verify" || path === "/auth/v1/token") json = session;
    else if (path === "/auth/v1/user") json = user;
    else if (path.endsWith("/lexi-reminders")) {
      assert.equal(
        req.headers().authorization,
        "Bearer " + session.access_token,
      );
      const data = req.postDataJSON();
      if (data.action === "key") json = { publicKey: "B" + "A".repeat(86) };
      if (data.action === "save") {
        reminder = data;
        json = { ok: true };
      }
      if (data.action === "status") json = { enabled: !!reminder, ...reminder };
      if (data.action === "test") json = { result: "sent" };
      if (data.action === "off") {
        reminder = undefined;
        json = { ok: true };
      }
    } else if (path.startsWith("/rest/")) {
      if (req.headers().authorization !== "Bearer " + session.access_token)
        throw Error("missing auth");
      if (path.endsWith("lexi_versions")) {
        const requested = Number(target.searchParams.get("revision")?.slice(3));
        json =
          target.searchParams.get("select") === "revision,saved_at"
            ? [...versions.keys()]
                .reverse()
                .slice(0, 10)
                .map((n) => ({
                  revision: n,
                  saved_at: new Date().toISOString(),
                }))
            : target.searchParams.get("select") === "revision"
              ? revision
                ? [{ revision }]
                : []
              : {
                  payload:
                    requested === revision ? payload : versions.get(requested),
                };
      } else if (path.endsWith("lexi_save")) {
        const body = req.postDataJSON();
        assert(!JSON.stringify(body.snapshot).includes("credentialId"));
        assert(!JSON.stringify(body.snapshot).includes('"feed"'));
        assert(body.snapshot.decks.length);
        if (casRace || body.expected !== revision) {
          json = -1;
          casRace = false;
        } else {
          payload = body.snapshot;
          json = ++revision;
          versions.set(revision, structuredClone(payload));
        }
      }
    }
    await route.fulfill({
      json,
      headers: { "access-control-allow-origin": "*" },
    });
  });
  const click = (t) => p.getByText(t, { exact: true }).first().click();
  const see = (t) => p.getByText(t).first().waitFor();
  const sign = async (password = false) => {
    if (!password) await click("電子郵件驗證碼");
    await p.locator("input[type=email]").fill(user.email);
    if (password) {
      await p.locator("input[type=password]").fill("test-only");
      await click("登入");
    } else {
      await click("寄送驗證碼");
      await p.locator("[autocomplete=one-time-code]").fill("123456");
      await click("驗證登入");
    }
    await see("確認帳號後");
    await click("啟用同步");
    await see("已同步 ·");
  };
  const rate = async (t) => {
    await click("今日");
    await click("開始今日複習");
    await click("顯示答案");
    await click(t);
    await see("顯示答案");
    await click("Lexi");
  };
  await p.goto(url);
  return { p, c, click, see, sign, rate, notify: () => notify() };
}
try {
  const a = await device();
  await a.click("開始學習");
  await a.rate("Easy");
  await a.click("設定");
  await a.sign();
  await a.see(/上次成功同步.*[0-9]/);
  await a.p.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await a.click("開啟每日提醒");
  await a.see("已儲存，每天 20:00");
  assert.equal(reminder.minute, 1200);
  const time = a.p.locator("input[type=time]");
  await time.focus();
  for (const height of [438, 812]) {
    await a.p.setViewportSize({ width: 375, height });
    await time.evaluate((el) => el.scrollIntoView({ block: "center" }));
    const nav = await a.p.locator("nav").boundingBox();
    const field = await time.boundingBox();
    const main = await a.p.locator("main").boundingBox();
    assert.equal(nav.y + nav.height, height);
    assert.equal(main.y + main.height, nav.y);
    assert(field.y >= 0 && field.y + field.height <= nav.y);
  }
  await time.fill("19:35");
  await a.click("儲存提醒設定");
  await a.see("已儲存，每天 19:35");
  assert.equal(reminder.minute, 1175);
  await a.click("今日");
  await a.click("設定");
  await a.click("發送測試通知");
  await a.see("測試已送交");
  assert.equal(await a.p.locator("input[type=time]").inputValue(), "19:35");
  await a.click("關閉提醒");
  await a.see("已關閉此裝置");
  assert.equal(reminder, undefined);
  console.log("PASS simulated subscription, time, test and unsubscribe");
  assert.equal(revision, 1);
  assert.equal(payload.decks[0].logs.length, 1);
  const b = await device();
  await b.sign(true);
  await b.see("今日學習");
  assert.equal(revision, 1);
  assert.equal(await b.p.locator(".metrics b").last().innerText(), "1");
  await b.c.setOffline(true);
  await b.rate("Easy");
  await b.see("離線中");
  await b.p.reload();
  await b.see("今日學習");
  assert.equal(await b.p.locator(".metrics b").last().innerText(), "2");
  await b.c.setOffline(false);
  await b.see("已同步 ·");
  assert.equal(payload.decks[0].logs.length, 2);
  a.notify();
  await a.click("今日");
  await a.p.waitForFunction(
    () =>
      document.querySelector(".metrics div:last-child b")?.innerText === "2",
  );
  await a.c.setOffline(true);
  await b.c.setOffline(true);
  await a.rate("Good");
  await b.rate("Hard");
  await a.c.setOffline(false);
  await a.p.waitForFunction(() =>
    document.querySelector(".syncStatus")?.innerText.includes("已同步"),
  );
  await a.click("設定");
  await a.click("立即同步");
  await b.c.setOffline(false);
  await b.see("已同步 ·");
  assert.equal(payload.decks.length, 1);
  const merged = payload.decks[0];
  assert.equal(merged.logs.length, 4);
  const [good, hard] = merged.logs.slice(-2);
  assert.equal(good.id, hard.id);
  assert.notEqual(good.eventId, hard.eventId);
  const engine = fsrs({ request_retention: 0.9, enable_fuzz: false });
  const first = engine.next(
    createEmptyCard(new Date(good.log.review)),
    new Date(good.log.review),
    3,
  );
  const expected = engine.next(first.card, new Date(hard.log.review), 2);
  assert.deepEqual(
    merged.cards[hard.id],
    JSON.parse(JSON.stringify(expected.card)),
  );
  await b.click("設定");
  await b.p.locator(".recovery summary").click();
  await b.see("同步前");
  await b.click("立即同步");
  await b.p.locator(".cloud button.primary:enabled").waitFor();
  assert.equal(payload.decks[0].logs.length, 4);
  console.log(
    "PASS two offline ratings on the same word, FSRS replay and sync backup",
  );
  // A restored remote backup lacks a word just reviewed offline on B.
  await b.c.setOffline(true);
  await b.click("今日");
  const nextWord = await b.p.locator(".entry strong").first().innerText();
  await b.rate("Easy");
  await b.see("離線中");
  const deck = payload.decks[0];
  const missing = deck.words.find((w) => w.word === nextWord);
  deck.words = deck.words.filter((w) => w.id !== missing.id);
  const restoredRevision = ++revision;
  await b.c.setOffline(false);
  await b.see("兩台裝置有衝突");
  await b.see(missing.word + " ·");
  assert.equal(revision, restoredRevision);
  await b.click("設定");
  await b.click("保留兩份");
  await b.see("已同步 ·");
  assert(
    payload.decks.some(
      (d) =>
        d.cards[missing.id]?.reps === 1 &&
        d.logs.some((l) => l.id === missing.id),
    ),
  );
  await a.c.close();
  await b.c.close();
  // Complete the daily quota, then sync an extra review to a fresh client.
  payload.decks[0].settings.limit = 3;
  revision++;
  const extra = await device();
  await extra.sign(true);
  await extra.click("繼續學習新單字");
  await extra.p.locator("dialog input").fill("1");
  await extra.click("開始額外學習");
  await extra.click("顯示答案");
  await extra.click("Easy");
  await extra.see("目前已完成");
  await extra.click("設定");
  await extra.click("立即同步");
  await extra.p.locator(".cloud button.primary:enabled").waitFor();
  assert.equal(payload.decks[0].logs.length, 5);
  assert.equal(payload.decks[0].settings.limit, 3);
  const other = await device();
  await other.sign(true);
  assert.equal(await other.p.locator(".metrics b").last().innerText(), "4");
  await other.click("單字庫");
  const suspended = payload.decks[0].words[0];
  await other.click(suspended.word);
  await other.click("暫停學習");
  await other.click("設定");
  await other.click("立即同步");
  await other.p.locator(".cloud button.primary:enabled").waitFor();
  assert.equal(payload.decks[0].holds[suspended.id], "pause");
  await extra.click("立即同步");
  await extra.click("單字庫");
  await extra.see("暫停與隱藏 · 1");
  await extra.click("設定");
  await extra.click("查看雲端版本");
  const preview = extra.p.getByText("預覽還原", { exact: true }).last();
  const confirm = extra.p.waitForEvent("dialog");
  const action = preview.click();
  const dialog = await confirm;
  assert.match(dialog.message(), /1 筆評級/);
  await dialog.accept();
  await action;
  await extra.p.locator(".hero").waitFor();
  assert.equal(await extra.p.locator(".metrics b").last().innerText(), "1");
  await extra.click("設定");
  await extra.click("立即同步");
  await extra.p.locator(".cloud button.primary:enabled").waitFor();
  assert.equal(payload.decks[0].logs.length, 1);
  assert.equal(payload.decks.length, 1);
  await extra.p.locator(".recovery summary").click();
  await extra.see("還原前");
  console.log(
    "PASS hold sync, cloud version selection, restore and local safety copy",
  );
  console.log("PASS extra review synced with unchanged daily limit");
  console.log(
    "PASS two isolated browsers: onboarding, download, offline reopen/retry, conflict copies",
  );
  await other.c.close();
  const before = revision;
  const huge = structuredClone(payload.decks[0]);
  huge.words[0].example = "字".repeat(2700000);
  extra.p.once("dialog", (d) => d.accept());
  await extra.p
    .locator("[type=file]")
    .setInputFiles({
      name: "large.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify({ ...huge, version: 2, others: [] })),
    });
  await extra.p.locator(".hero").waitFor();
  await extra.click("設定");
  await extra.see("已超過上限");
  await extra.click("立即同步");
  await extra.see("合併後快照超過");
  assert.equal(revision, before);
  const download = extra.p.waitForEvent("download");
  await extra.click("完整備份");
  const { readFileSync } = await import("node:fs");
  const exported = JSON.parse(readFileSync(await (await download).path()));
  assert.equal(exported.words[0].example.length, 2700000);
  assert.deepEqual(exported.logs, huge.logs);
  console.log("PASS oversized snapshot blocked, local export intact");
} finally {
  await browser.close();
}
