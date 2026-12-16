import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import fs from "node:fs";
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
  await p.locator("[type=file]").setInputFiles({
    name: "backup.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(first)),
  });
  await p.locator(".hero").waitFor();
  await p.close();
  await c.setOffline(true);
  p = await c.newPage();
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
  await p.clock.install({ time: new Date(Date.now() + 86400000) });
  await p.reload();
  await p.locator(".hero").waitFor();
  assert.equal(await p.locator(".metrics b").nth(2).innerText(), "0");
  assert.ok(Number(await p.locator(".metrics b").first().innerText()) >= 3);
  console.log("PASS");
} finally {
  await browser.close();
}
