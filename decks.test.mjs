import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import fs from "node:fs";
const b = await chromium.launch({
  executablePath: process.env.LEXI_CHROMIUM ?? "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const url = process.env.LEXI_URL ?? "http://127.0.0.1:4173/dist/";
  const p = await b.newPage({ viewport: { width: 320, height: 680 } });
  p.setDefaultTimeout(8000);
  const click = (t) => p.getByText(t, { exact: true }).first().click();
  const see = (t) => p.getByText(t, { exact: true }).first().waitFor();
  const fit = async () =>
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  const backup = async () => {
    await click("設定");
    const saved = p.waitForEvent("download");
    await click("完整備份");
    return JSON.parse(fs.readFileSync(await (await saved).path()));
  };
  const load = async (data) => {
    await click("設定");
    await p.locator("[type=file]").setInputFiles({
      name: "backup.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(data)),
    });
    await p.locator(".hero").waitFor();
  };
  p.on("dialog", (d) => d.accept());
  p.on("pageerror", (e) => console.error(e));
  await p.goto(url);
  await see("歡迎使用 Lexi");
  await fit();
  await click("開始學習");
  await click("開始今日複習");
  await click("顯示答案");
  await click("Easy");
  await click("Lexi");
  const first = await backup();
  assert.equal(first.logs.length, 1);
  await click("管理單字庫");
  await click("建立單字庫");
  await p.locator(".manager input").fill("讀書會");
  await click("建立空白庫");
  await see("單字庫 · 0");
  await fit();
  const remote =
    "https://raw.githubusercontent.com/example/example/main/list.json";
  let rows = [{ word: "essential", meaning: "必需" }];
  await p.route(remote, (route) =>
    route.fulfill({
      json: rows,
      headers: { "Access-Control-Allow-Origin": "*" },
    }),
  );
  await click("連結 GitHub 單字庫");
  await p.locator("[name=url]").fill(remote);
  await click("儲存並同步");
  await see("單字庫 · 1");
  await click("今日");
  await click("開始今日複習");
  await click("顯示答案");
  await click("Easy");
  await see("目前已完成");
  rows = [
    { word: "essential", meaning: "必要的" },
    { word: "pool", meaning: "池塘" },
  ];
  await p.reload();
  await see("新增 1 · 更新 1 · 保留本機差異 0");
  const both = await backup();
  assert.equal(both.words.length, 2);
  assert.equal(both.words[0].meaning, "必要的");
  assert.equal(both.logs.length, 1);
  assert.deepEqual(both.others[0].cards, first.cards);
  await click("單字庫");
  await click("essential");
  await click("編輯");
  await p.locator("[name=meaning]").fill("自己修改");
  await click("儲存");
  await see("單字庫 · 2");
  await p.reload();
  await see("新增 0 · 更新 0 · 保留本機差異 1");
  await click("管理單字庫");
  await p.locator(".choice").filter({ hasText: "學測核心" }).click();
  await see("學測核心");
  const switched = await backup();
  assert.equal(switched.others[0].words[0].meaning, "自己修改");
  assert.deepEqual(switched.cards, first.cards);
  await load(switched);
  assert.deepEqual((await backup()).others, switched.others);
  const { others, name, feed, ...old } = first;
  old.version = 1;
  await load(old);
  await see("我的單字庫");
  assert.deepEqual((await backup()).logs, first.logs);
  await p.evaluate(async () => {
    const db = await new Promise((resolve) => {
      const req = indexedDB.open("lexi");
      req.onsuccess = () => resolve(req.result);
    });
    const tx = db.transaction(["personal", "lexicon"], "readwrite");
    const personal = tx.objectStore("personal"),
      lexicon = tx.objectStore("lexicon");
    const req = personal.get("data");
    req.onsuccess = () => {
      const { others, name, feed, ...rest } = req.result;
      personal.put(rest, "data");
    };
    const w = lexicon.get("words");
    w.onsuccess = () => lexicon.put(w.result.active, "words");
    await new Promise((resolve) => (tx.oncomplete = resolve));
  });
  await p.reload();
  await see("我的單字庫");
  await click("開始今日複習");
  await click("顯示答案");
  await click("Good");
  await p.getByText("顯示答案", { exact: true }).waitFor();
  await click("Lexi");
  await p.reload();
  assert.equal((await backup()).logs.length, 2);
  await click("單字庫");
  await p
    .locator("[type=file]")
    .setInputFiles({
      name: "list.md",
      mimeType: "text/markdown",
      buffer: Buffer.from(
        "|單字|詞性與意思|測驗次數|\n|---|---|---|\n|enrich|vt. 豐富|12|",
      ),
    });
  await see("單字庫 · 71");
  const imported = await backup();
  assert.equal(imported.words.at(-1).pos, "vt.");
  assert.equal(imported.logs.length, 2);
  const fresh = await b.newPage();
  await fresh.goto(url);
  await fresh.getByText("空白單字庫").click();
  await fresh.getByText("建立空白庫").click();
  await fresh.getByText("連結 GitHub 單字庫").click();
  await fresh
    .locator("[name=url]")
    .fill(
      "https://raw.githubusercontent.com/james99ii67-hub/lexi/main/public/example.json",
    );
  await fresh.getByText("儲存並同步").click();
  await fresh
    .getByText("單字庫 · 1", { exact: true })
    .waitFor({ timeout: 15000 });
  await fresh.getByText("improve", { exact: true }).waitFor();
  console.log("Markdown and GitHub Raw PASS");
  console.log(
    "PASS: decks, local conflict, automatic sync (mock feed), old database and backups",
  );
} finally {
  await b.close();
}
