import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import fs from "node:fs";
const url = process.env.LEXI_URL ?? "http://127.0.0.1:4173/dist/";
const fromInput = process.argv.includes("--stdin");
if (fromInput) assert.equal(url, "http://127.0.0.1:4173/dist/");
const rows = fromInput
  ? JSON.parse(fs.readFileSync(0, "utf8"))
  : [{ id: "one", word: "word", meaning: "字" }];
const count = rows.length;
assert(count > 0);
const fake = "github_pat_" + crypto.randomUUID().replaceAll("-", "");
const b = await chromium.launch({
  executablePath: process.env.LEXI_CHROMIUM ?? "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const context = await b.newContext({ viewport: { width: 375, height: 812 } });
  let requests = 0,
    denied = false;
  const endpoint =
    "https://api.github.com/repos/demo/words/contents/vocabulary.json?ref=main";
  await context.route("https://api.github.com/**", async (route) => {
    const r = route.request();
    assert.equal(r.url(), endpoint);
    assert.equal(r.method(), "GET");
    assert.equal(r.headers().authorization, "Bearer " + fake);
    requests++;
    await route.fulfill({
      status: denied ? 401 : 200,
      json: denied ? {} : rows,
      headers: { "access-control-allow-origin": "*" },
    });
  });
  const p = await context.newPage();
  p.setDefaultTimeout(12000);
  const click = (t) => p.getByText(t, { exact: true }).first().click();
  const see = (t) => p.getByText(t, { exact: true }).first().waitFor();
  const authCount = () =>
    p.evaluate(async () => {
      const db = await new Promise((resolve) => {
        const r = indexedDB.open("lexi");
        r.onsuccess = () => resolve(r.result);
      });
      const r = db.transaction("personal").objectStore("personal").getAllKeys();
      return new Promise(
        (resolve) =>
          (r.onsuccess = () =>
            resolve(r.result.filter((k) => k.startsWith("auth-")).length)),
      );
    });
  await p.goto(url);
  await p.getByText("空白單字庫").click();
  await click("建立空白庫");
  await click("連結 GitHub 單字庫");
  await click("私人儲存庫");
  assert(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  await p.locator("[name=url]").fill("demo/words");
  await p.locator("input[type=password]").fill(fake);
  await p.locator(".privateSource input[type=checkbox]").check();
  await click("儲存並同步");
  await see("單字庫 · " + count);
  assert.equal(await authCount(), 1);
  await click("今日");
  await click("開始今日複習");
  await click("顯示答案");
  await click("Easy");
  await p
    .locator(".flash h1")
    .filter({ hasNotText: rows[0].word })
    .or(p.locator(".hero"))
    .first()
    .waitFor();
  await click("Lexi");
  rows[0].meaning += " (test)";
  rows.push({ id: "test-entry", word: "testing-lexi-update", meaning: "測試" });
  await p.reload();
  await see("新增 1 · 更新 1 · 保留本機差異 0");
  await click("設定");
  const download = p.waitForEvent("download");
  await click("完整備份");
  const raw = fs.readFileSync(await (await download).path(), "utf8");
  assert(
    !raw.includes(fake) &&
      !raw.includes("credentialId") &&
      !raw.includes("ciphertext"),
  );
  const backup = JSON.parse(raw);
  assert.equal(backup.logs.length, 1);
  assert.equal(backup.words.length, count + 1);
  assert(backup.cards[rows[0].id].reps === 1);
  denied = true;
  await p.reload();
  await p.getByRole("status").filter({ hasText: "到期" }).waitFor();
  await click("單字庫");
  await see("單字庫 · " + (count + 1));
  await click("管理同步來源");
  await click("解除連結");
  await see("連結 GitHub 單字庫");
  assert.equal(await authCount(), 0);
  const before = requests;
  await p.reload();
  await p.locator(".hero").waitFor();
  assert.equal(requests, before);
  console.log(
    "PASS: private feed",
    count,
    "items, automatic merge, FSRS, backup redaction, expiry and disconnect",
  );
} finally {
  await b.close();
}
