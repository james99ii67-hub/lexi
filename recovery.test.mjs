import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import fs from "node:fs";
const b = await chromium.launch({
  executablePath: process.env.LEXI_CHROMIUM ?? "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const c = await b.newContext({
    viewport: { width: 320, height: 700 },
    colorScheme: "dark",
  });
  const p = await c.newPage();
  p.setDefaultTimeout(6500);
  const click = (t) => p.getByText(t, { exact: true }).first().click();
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  let accept = true;
  p.on("dialog", (d) => (accept ? d.accept() : d.dismiss()));
  const time = new Date("2026-12-31T23:59:30+08:00");
  await p.clock.setFixedTime(time);
  await p.goto("http://127.0.0.1:4173/dist/");
  await click("開始學習");
  await p.locator(".hero").waitFor();
  await p.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await c.setOffline(true);
  async function backup() {
    await click("設定");
    const d = p.waitForEvent("download");
    await click("完整備份");
    return JSON.parse(fs.readFileSync(await (await d).path()));
  }
  async function grade(r) {
    await click("顯示答案");
    await click(r);
    await p.locator(".undoRating").waitFor();
  }
  async function undo() {
    await p.locator(".undoRating").click();
    await p.locator(".undoRating").waitFor({ state: "hidden" });
  }
  const title = () => p.locator(".flash h1").innerText();
  await click("開始今日複習");
  const word = await title();
  await grade("Easy");
  await undo();
  assert.equal(await title(), word);
  await grade("Again");
  await click("Lexi");
  const original = await backup();
  assert.equal(original.logs.length, 1);
  await click("今日");
  await click("開始今日複習");
  const hidden = await title();
  await click("隱藏至明天");
  await click("開始今日複習");
  const held = await title();
  assert.notEqual(held, hidden);
  await click("暫停學習");
  await p
    .getByText("恢復學習", { exact: true })
    .or(p.locator(".hero"))
    .first()
    .waitFor();
  await p.locator(".hero").waitFor();
  await p.reload();
  await click("單字庫");
  await click("暫停與隱藏 · 2");
  assert.equal(await p.locator(".entry").count(), 2);
  await click(held);
  await click("恢復學習");
  await p.getByText("暫停學習", { exact: true }).waitFor();
  await click("暫停學習");
  await p
    .getByText("恢復學習", { exact: true })
    .or(p.locator(".hero"))
    .first()
    .waitFor();
  await click("恢復學習");
  await p.getByText("暫停學習", { exact: true }).waitFor();
  await click("‹ 返回");
  await click(hidden);
  await click("‹ 返回");
  await click("顯示全部單字");
  await click(held);
  await click("暫停學習");
  await p
    .getByText("恢復學習", { exact: true })
    .or(p.locator(".hero"))
    .first()
    .waitFor();
  await click("今日");
  await p.clock.setFixedTime(new Date(+time + 90000));
  await p.reload();
  await click("單字庫");
  await click("暫停與隱藏 · 1");
  assert.equal(await p.locator(".entry strong").innerText(), held);
  await click("今日");
  await click("開始今日複習");
  assert.equal(await title(), word);
  await grade("Good");
  await undo();
  await click("Lexi");
  const undone = await backup();
  assert.deepEqual(undone.logs, original.logs);
  assert.deepEqual(undone.cards, original.cards);
  await click("今日");
  await click("開始今日複習");
  await grade("Hard");
  await click("Lexi");
  const current = await backup();
  assert.equal(current.logs.length, 2);
  await p.locator(".recovery summary").click();
  const restore = () => p.locator(".recovery details button").first().click();
  accept = false;
  const cancelDialog = p.waitForEvent("dialog");
  await restore();
  await cancelDialog;
  accept = true;
  assert.equal((await backup()).logs.length, 2);
  await restore();
  await p.locator(".hero").waitFor();
  assert.deepEqual((await backup()).logs, original.logs);
  await p.locator(".recovery summary").click();
  await restore();
  await p.locator(".hero").waitFor();
  const restored = await backup();
  for (const k of ["logs", "cards", "holds", "words"])
    assert.deepEqual(restored[k], current[k]);
  assert(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  for (let i = 2; i <= 9; i++) {
    await p.clock.setFixedTime(new Date(+time + i * 86400000));
    await p.locator("input[name=limit]").fill(String(i));
    const saved = p.waitForEvent("dialog");
    await click("儲存設定");
    assert.equal((await saved).message(), "已儲存設定");
  }
  await p.locator(".recovery summary").click();
  assert.equal(
    await p.locator(".recovery b").filter({ hasText: "每日" }).count(),
    7,
  );
  for (let i = 0; i < 2; i++) {
    await restore();
    await p.locator(".hero").waitFor();
    await click("設定");
    await p.locator(".recovery summary").click();
  }
  assert.equal(
    await p.locator(".recovery b").filter({ hasText: "還原前" }).count(),
    3,
  );
  assert.deepEqual(errors, []);
  console.log(
    "PASS undo, daily rollover, holds, automatic/reversible restore, offline 320px",
  );
} finally {
  await b.close();
}
