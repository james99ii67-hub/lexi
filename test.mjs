import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createEmptyCard, fsrs } from "ts-fsrs";
const browser = await chromium.launch({
  executablePath: process.env.LEXI_CHROMIUM ?? "/usr/bin/chromium",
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
    if (t === "Again") {
      const source = p.locator(".answer p").last();
      await p.locator(".answer").evaluate(async (el) => {
        await Promise.all(
          el.getAnimations().map((animation) => animation.finished),
        );
      });
      await source.evaluate((el) =>
        el.append(" correspondence 來源與原例句".repeat(50)),
      );
      for (const [width, height] of [
        [320, 568],
        [393, 852],
        [375, 812],
      ]) {
        await p.setViewportSize({ width, height });
        const main = p.locator("main");
        const bar = p.locator(".ratings");
        await main.evaluate((el) => (el.scrollTop = 0));
        const pane = await main.boundingBox();
        const row = await bar.boundingBox();
        assert.equal(pane.y + pane.height, row.y);
        assert.equal(row.y + row.height, height);
        await source.evaluate((el) => el.scrollIntoView({ block: "end" }));
        const notes = await source.boundingBox();
        assert(notes.y + notes.height <= row.y + 1);
        assert.deepEqual(await bar.boundingBox(), row);
        await fit();
      }
    }
    await click(t);
    await p.locator(".ratings").waitFor({ state: "detached" });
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
  const weakToggle = p.locator("button[aria-controls=weakList]");
  assert.equal(await weakToggle.getAttribute("aria-expanded"), "false");
  await weakToggle.click();
  const weakRows = p.locator("#weakList .row");
  assert((await weakRows.count()) > 0);
  assert(
    (await weakToggle.innerText()).includes((await weakRows.count()) + " 個"),
  );
  await weakToggle.click();
  assert.equal(await weakRows.count(), 0);
  // An offline, completed day with a small deck and one scheduled card.
  await p.clock.setFixedTime(start);
  await p.reload();
  await click("設定");
  p.on("dialog", (d) => d.accept());
  const fixture = structuredClone(first);
  const easy = fixture.logs.find(({ log }) => log.rating === 4);
  fixture.logs = [easy];
  fixture.cards = { [easy.id]: first.cards[easy.id] };
  fixture.settings.limit = 1;
  fixture.words = [
    first.words.find((w) => w.id === easy.id),
    ...first.words.filter((w) => w.id !== easy.id).slice(0, 11),
  ];
  for (const [i, word] of fixture.words.entries())
    word.source = "學測英文第 " + i + " 題｜" + "例句與近義詞辨析".repeat(8);
  await p.locator("[type=file]").setInputFiles({
    name: "small.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(fixture)),
  });
  const more = "繼續學習新單字";
  const begin = "開始額外學習";
  const amount = p.locator("dialog input");
  await p.locator(".hero").waitFor();
  await click("單字庫");
  const tiers = p.getByLabel("詞彙等級");
  await tiers.selectOption("表內");
  const listedCount = await p.locator(".levelBadge").count();
  assert(listedCount > 0);
  await tiers.selectOption("表外");
  const outsideCount = await p.locator(".levelBadge").count();
  await tiers.selectOption("片語");
  assert.equal(
    listedCount + outsideCount + (await p.locator(".levelBadge").count()),
    12,
  );
  await tiers.selectOption("");
  await click("統計");
  await click("大考中心詞彙分級");
  await p.getByText("表內 " + listedCount + " 筆", { exact: true }).waitFor();
  await fit();
  await click("大考中心詞彙分級");
  const sources = p.locator("button[aria-controls=sourceList]");
  const entries = p.locator("#sourceList p");
  assert.equal(await sources.getAttribute("aria-expanded"), "false");
  await sources.click();
  assert.equal(await entries.count(), 12);
  assert.equal(await entries.filter({ hasText: "1 / 1" }).count(), 1);
  await entries.nth(6).evaluate((el) => el.scrollIntoView());
  assert(Math.abs((await sources.boundingBox()).y) < 3);
  await fit();
  await sources.click();
  assert.equal(await entries.count(), 0);
  const weak = await p.getByText("易忘單字", { exact: true }).boundingBox();
  assert(weak.y > 0 && weak.y < 710);
  await weakToggle.click();
  await p.locator("#weakList p").waitFor();
  await weakToggle.click();
  await click("今日");
  await click(more);
  await fit();
  assert(await p.getByText("+20", { exact: true }).isDisabled());
  await click("+10");
  assert.equal(await amount.inputValue(), "10");
  await amount.fill("12");
  await click(begin);
  assert(await amount.isVisible());
  await click("+5");
  await click(begin);
  for (let i = 0; i < 5; i++) {
    await click("顯示答案");
    await click("Easy");
  }
  await p.locator(".hero").waitFor();
  assert.deepEqual(await p.locator(".metrics b").allTextContents(), [
    "0",
    "0",
    "6",
    "6",
  ]);
  await p.locator(".undoRating").click();
  await p.getByText("額外學習 · 剩餘 1 個").waitFor();
  await click("顯示答案");
  await click("Easy");
  await click(more);
  await amount.fill("2");
  await click(begin);
  await click("顯示答案");
  await click("Good");
  await p.getByText("額外學習 · 剩餘 1 個").waitFor();
  await click("Lexi");
  await p.reload();
  await click("設定");
  const extra = await backup();
  assert.deepEqual(extra.cards[easy.id], fixture.cards[easy.id]);
  assert.deepEqual(extra.settings, fixture.settings);
  assert.equal(new Set(extra.logs.map((l) => l.id)).size, 7);
  assert.equal(extra.logs.length, 7);
  assert.equal(extra.logs.at(-1).log.rating, 3);
  await click("今日");
  await click(more);
  await click(begin);
  await click("顯示答案");
  await p.clock.setFixedTime(new Date(+start + 86400000));
  await click("Easy");
  await p.locator(".hero").waitFor();
  assert.deepEqual(await p.locator(".metrics b").allTextContents(), [
    "1",
    "1",
    "0",
    "7",
  ]);
  assert.equal(await p.getByText(more).count(), 0);
  console.log(
    "PASS extra study: presets, custom count, exit, offline persistence and rollover",
  );
  await p.setViewportSize({ width: 320, height: 568 });
  await p.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await click("設定");
  await p.getByText(/本機同步快照估計/).waitFor();
  await fit();
  const one = structuredClone(fixture);
  one.words = [
    { ...one.words[0], word: "consider", example: "They considered it." },
  ];
  one.logs = [];
  one.cards = {};
  for (let i = 0; i < 4; i++) {
    const time = new Date(+start + 86400000 - 60000 + i * 10000);
    const { card, log } = fsrs({ enable_fuzz: false }).next(
      one.cards[easy.id] ?? createEmptyCard(time),
      time,
      3,
    );
    one.cards[easy.id] = card;
    one.logs.push({ id: easy.id, log });
  }
  await p
    .locator("[type=file]")
    .setInputFiles({
      name: "one.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(one)),
    });
  await p.locator(".hero").waitFor();
  await click("統計");
  await p.getByText(/今日已學習 1 個單字，評級 4 次/).waitFor();
  await fit();
  await click("測驗");
  await click("例句填空");
  assert.equal(await p.locator(".flash h1").innerText(), "They ____ it.");
  assert.equal(await p.locator(".flash button").count(), 0);
  await p.locator(".flash input").fill("CONSIDERED");
  await click("顯示答案");
  await p.getByText("答對了！").waitFor();
  await fit();
  await click("Lexi");
  await click("設定");
  assert.equal((await backup()).logs.length, 4);
  console.log("PASS capacity, repeated reviews, cloze and offline practice");
} finally {
  await browser.close();
}
