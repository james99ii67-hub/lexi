import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createEmptyCard, fsrs } from "ts-fsrs";
const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const c = await browser.newContext({ viewport: { width: 375, height: 812 } });
  let p = await c.newPage();
  p.setDefaultTimeout(15000);
  p.on("pageerror", console.error);
  const url = process.env.LEXI_URL ?? "http://127.0.0.1:4173/dist/";
  const click = (t) => p.getByText(t, { exact: true }).first().click();
  const fit = async () =>
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  const start = new Date("2026-01-31T23:59:30+08:00");
  await p.clock.setFixedTime(start);
  await p.goto(url);
  await click("開始學習");
  await p.locator(".hero").waitFor();
  await p.screenshot({ path: "mobile.png" });
  await p.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  for (const t of ["單字庫", "測驗", "統計", "設定", "今日"]) {
    await click(t);
    await fit();
  }
  await click("測驗");
  await click("學測四選一");
  for (let i = 0; i < 8; i++) {
    await p.locator(".choice").first().click();
    await click("繼續");
  }
  await click("重練錯題");
  await click("離開");
  await click("今日");
  await click("開始今日複習");
  for (const t of ["Again", "Hard", "Good", "Easy"]) {
    await click("顯示答案");
    await fit();
    await click(t);
  }
  await click("Lexi");
  await click("設定");
  async function backup() {
    const d = p.waitForEvent("download");
    await click("完整備份");
    return JSON.parse(fs.readFileSync(await (await d).path()));
  }
  const first = await backup();
  const engine = fsrs({ request_retention: 0.9, enable_fuzz: false });
  for (const { id, log } of first.logs) {
    const result = engine.next(createEmptyCard(start), start, log.rating);
    assert.deepEqual(JSON.parse(JSON.stringify(result)), {
      card: first.cards[id],
      log,
    });
  }
  assert.deepEqual(
    first.logs.map((l) => l.log.rating),
    [1, 2, 3, 4],
  );
  assert.equal(
    new Set(Object.values(first.cards).map((x) => x.stability)).size,
    4,
  );
  p.on("dialog", (d) => {
    console.log(d.message());
    d.accept();
  });
  for (let i = 0; i < 2; i++) {
    await click("單字庫");
    await p.locator("[type=file]").setInputFiles({
      name: "words.csv",
      mimeType: "text/csv",
      buffer: Buffer.from("word,meaning\nessential,必要\ntest,測試"),
    });
    await p.getByText("單字庫 · 71").waitFor();
  }
  await click("設定");
  assert.deepEqual((await backup()).cards, first.cards);
  const damaged = structuredClone(first);
  damaged.cards[first.logs[0].id].state = 99;
  const rejected = p.waitForEvent("dialog");
  await p.locator("[type=file]").setInputFiles({
    name: "damaged.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(damaged)),
  });
  assert.match((await rejected).message(), /無效的 Lexi 備份/);
  assert.deepEqual((await backup()).logs, first.logs);
  await p.locator("[type=file]").setInputFiles({
    name: "backup.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(first)),
  });
  await p.locator(".hero").waitFor();
  await p.close();
  await c.setOffline(true);
  p = await c.newPage();
  await p.clock.setFixedTime(start);
  p.setDefaultTimeout(4000);
  await p.goto(url);
  await click("設定");
  const restored = await backup();
  for (const k of ["words", "cards", "logs", "settings"])
    assert.deepEqual(restored[k], first[k]);
  await click("今日");
  await click("開始今日複習");
  await click("顯示答案");
  await click("Good");
  await p.getByText("顯示答案", { exact: true }).waitFor();
  await p.reload();
  await p.locator(".hero").waitFor();
  assert.equal(await p.locator(".metrics b").last().innerText(), "5");
  await click("統計");
  const history = p.locator(".bars").first().locator("div");
  const forecast = p.locator(".bars").last().locator("div");
  assert.equal(await history.last().textContent(), "501/31");
  assert.deepEqual(await forecast.allTextContents(), [
    "402/01",
    "002/02",
    "002/03",
    "002/04",
    "002/05",
    "002/06",
    "002/07",
  ]);
  await click("最近 7 天 ▾");
  assert.equal(await history.count(), 30);
  assert.equal(await forecast.count(), 7);
  await p.clock.setFixedTime(new Date(+start + 86400000));
  await p.reload();
  await p.locator(".hero").waitFor();
  assert.equal(await p.locator(".metrics b").nth(2).innerText(), "0");
  assert.ok(Number(await p.locator(".metrics b").first().innerText()) >= 3);
  await click("統計");
  assert.equal(await forecast.last().textContent(), "102/08");
  await click("今日");
  await click("開始今日複習");
  for (const rating of ["Again", "Hard"]) {
    await click("顯示答案");
    await click(rating);
  }
  await p.getByText("顯示答案", { exact: true }).waitFor();
  await click("Lexi");
  await click("統計");
  await p.getByText(/累計回想成功率\s*50%/).waitFor();
  assert.equal(await history.last().textContent(), "202/01");
  console.log("PASS");
} finally {
  await browser.close();
}
