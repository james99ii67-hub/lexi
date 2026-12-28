import { repository, type Box } from "./privateFeed";
function stringOrArray(v: unknown): string | string[] {
  return (v ?? []) as string | string[];
}
import { openDB } from "idb";
import { type Card, type ReviewLog } from "ts-fsrs";
import Papa from "papaparse";
export type Word = {
  id: string;
  word: string;
  pos: string;
  meaning: string;
  example: string;
  translation: string;
  collocations: string[];
  synonyms: string[];
  confusions: string[];
  tags: string[];
  source: string;
  createdAt: string;
  updatedAt: string;
};
export const defaults = { limit: 20, retention: 90, exam: "", theme: "自動" };
export type Personal = {
  holds?: Record<string, string>;
  cards: Record<string, Card>;
  logs: { id: string; log: ReviewLog; eventId?: string; retention?: number }[];
  settings: typeof defaults;
};
export type Feed = {
  privateRepo?: boolean;
  credentialId?: string;
  url: string;
  auto: boolean;
  checked: string;
  summary: string;
  baseline: Record<string, string>;
};
export type Deck = Personal & { name: string; words: Word[]; feed?: Feed };
export type Data = Deck & { revision: number; others: Deck[] };
export function empty(name: string, words: Word[] = []): Deck {
  return {
    name,
    words,
    holds: undefined,
    cards: {},
    logs: [],
    feed: undefined,
    settings: { ...defaults },
  };
}
export function current({ revision, others, ...deck }: Data): Deck {
  return deck;
}
export function rawUrl(value: string) {
  const url = new URL(value.trim());
  if (
    url.origin !== "https://raw.githubusercontent.com" ||
    /github_pat_|ghp_/i.test(value) ||
    url.search ||
    url.hash ||
    url.username ||
    url.password ||
    !/^\/[^/]+\/[^/]+\/[^/]+\/.+\.json$/i.test(url.pathname)
  )
    throw Error("請使用公開的 GitHub Raw JSON 網址，不含權杖或查詢參數");
  return url.href;
}
const db = await openDB("lexi", 1, {
  upgrade(d) {
    d.createObjectStore("lexicon");
    d.createObjectStore("personal");
  },
});
export async function read(): Promise<Data> {
  const tx = db.transaction(["lexicon", "personal"]);
  const [words, p] = await Promise.all([
    tx.objectStore("lexicon").get("words"),
    tx.objectStore("personal").get("data"),
  ]);
  if (!p) return { ...empty("我的單字庫"), revision: 0, others: [] };
  if (!p.others) return { ...p, words, name: "我的單字庫", others: [] };
  return {
    ...p,
    words: words.active,
    others: p.others.map((d: Deck, i: number) => ({
      ...d,
      words: words.rest[i],
    })),
  };
}
export async function anchor(): Promise<
  import("./snapshots").Anchor | undefined
> {
  return db.get("personal", "cloud-anchor");
}
export async function checkpoint(
  value: import("./snapshots").Anchor,
  revision: number,
) {
  const tx = db.transaction("personal", "readwrite");
  const prev = await tx.store.get("data");
  if ((prev?.revision ?? 0) !== revision)
    throw Error("資料已更新，請重新整理後再試");
  await tx.store.put(value, "cloud-anchor");
  await tx.done;
}
export async function getBox(id: string): Promise<Box | undefined> {
  return db.get("personal", "auth-" + id);
}
export type Recovery = {
  at: number;
  key: string;
  words: number;
  logs: number;
  decks: number;
};
export async function recoveryList(): Promise<Recovery[]> {
  return (await db.get("personal", "recovery-index")) ?? [];
}
export async function recoveryRead(item: Recovery) {
  const version = await db.get("personal", item.key);
  if (!version || version.at !== item.at)
    throw Error("版本已變動，請重新開啟設定");
  return version.snapshot;
}
export async function write(
  { words, others, ...p }: Data,
  edit: boolean,
  box?: Box,
  before?: import("./snapshots").Snapshot,
  restoring: boolean | "sync" = false,
) {
  const tx = db.transaction(["lexicon", "personal"], "readwrite"),
    store = tx.objectStore("personal");
  const prev = await store.get("data");
  if ((prev?.revision ?? 0) !== p.revision - 1)
    throw Error("另一個分頁已更新資料，請重新整理。");
  // Save the previous committed state atomically with the change. Never store credentials.
  if (before?.decks.length) {
    const index: Recovery[] = (await store.get("recovery-index")) ?? [];
    const at = Date.now();
    const key =
      restoring === "sync"
        ? "sync-" + p.revision
        : restoring
          ? "restore-" + p.revision
          : "daily-" + day(new Date(at));
    if (!index.some((v) => v.key === key)) {
      const item = {
        key,
        at,
        decks: before.decks.length,
        words: before.decks.reduce((n, d) => n + d.words.length, 0),
        logs: before.decks.reduce((n, d) => n + d.logs.length, 0),
      };
      const keep: Recovery[] = [];
      let dailyCount = 0,
        syncCount = 0,
        restoreCount = 0;
      for (const v of [item, ...index]) {
        if (
          v.key.startsWith("daily-")
            ? ++dailyCount <= 7
            : v.key.startsWith("sync-")
              ? ++syncCount <= 3
              : ++restoreCount <= 3
        )
          keep.push(v);
        else await store.delete(v.key);
      }
      await store.put({ at, snapshot: before }, key);
      await store.put(keep, "recovery-index");
    }
  }
  const kept = new Set([p, ...others].map((d) => d.feed?.credentialId));
  for (const deck of [prev, ...(prev?.others ?? [])]) {
    const id = deck?.feed?.credentialId;
    if (id && !kept.has(id)) await store.delete("auth-" + id);
  }
  if (box && p.feed?.credentialId)
    await store.put(box, "auth-" + p.feed.credentialId);
  if (edit || !prev?.others)
    await tx
      .objectStore("lexicon")
      .put({ active: words, rest: others.map((d) => d.words) }, "words");
  await store.put(
    { ...p, others: others.map(({ words, ...rest }) => rest) },
    "data",
  );
  await tx.done;
}
export const day = (d: Date) =>
  new Date(+d + 28800000).toISOString().slice(0, 10);
export const lists = [
  "tags",
  "synonyms",
  "confusions",
  "collocations",
] as const;
export function parse(raw: string, csv: boolean) {
  if (!csv) return JSON.parse(raw);
  const r = Papa.parse(raw, { header: true, skipEmptyLines: "greedy" });
  if (r.errors.length) throw Error("CSV 格式錯誤");
  return r.data;
}
export function merge(old: Word[], rows: any[]): Word[] {
  if (!Array.isArray(rows) || !rows.length) throw Error("需要非空白單字陣列");
  const out = old.slice();
  const names = new Map(old.map((w, i) => [w.word.toLowerCase(), i]));
  const ids = new Map(old.map((w, i) => [w.id, i]));
  for (const row of rows) {
    const word = row.word?.trim(),
      now = new Date().toISOString();
    if (!word || !row.meaning?.trim()) throw Error("缺少 word 或 meaning");
    const i = names.get(word.toLowerCase()) ?? -1,
      j = ids.get(row.id) ?? -1;
    if (j >= 0 && i !== j) throw Error("ID 與單字衝突：" + word);
    const prev = i >= 0 ? out[i] : undefined,
      id = prev?.id || row.id || crypto.randomUUID();
    if (typeof id !== "string" || id in Object.prototype || !id.trim())
      throw Error("無效 ID");
    const w: Word = {
      pos: "",
      example: "",
      translation: "",
      source: "自行匯入",
      ...prev,
      ...row,
      id,
      word,
      createdAt: prev?.createdAt || row.createdAt || now,
      updatedAt: row.updatedAt || now,
    };
    for (const k of lists) {
      const v = stringOrArray(w[k]);
      w[k] = typeof v === "string" ? v.split("|").filter(Boolean) : v;
      if (!Array.isArray(w[k]) || w[k].some((x) => typeof x !== "string"))
        throw Error(k + " 格式錯誤");
    }
    for (const k of [
      "pos",
      "source",
      "example",
      "translation",
      "createdAt",
      "updatedAt",
    ] as const)
      if (typeof w[k] !== "string") throw Error(k + " 格式錯誤");
    if (i < 0) {
      names.set(word.toLowerCase(), out.length);
      ids.set(id, out.length);
      out.push(w);
    } else out[i] = w;
  }
  return out;
}
function validate(x: any): Deck {
  const fail = () => {
    throw Error("無效的 Lexi 備份");
  };
  if (!x.name?.trim() || !Array.isArray(x.logs) || !x.cards || !x.settings)
    fail();
  const words =
      Array.isArray(x.words) && !x.words.length ? [] : merge([], x.words),
    ids = new Set(words.map((w) => w.id));
  if (
    words.length !== x.words.length ||
    x.words.some((w: Word) => !ids.has(w.id))
  )
    fail();
  if (x.holds !== undefined) {
    if (!x.holds || typeof x.holds !== "object" || Array.isArray(x.holds))
      fail();
    for (const [id, value] of Object.entries(x.holds))
      if (
        !ids.has(id) ||
        typeof value !== "string" ||
        !(value === "pause" || /^\d{4}-\d{2}-\d{2}$/.test(value))
      )
        fail();
  }
  // Convert only FSRS fields. Word IDs in holds can themselves be "review" or "due".
  function dates(record: any) {
    for (const key of ["review", "due", "last_review"])
      if (typeof record[key] === "string") record[key] = new Date(record[key]);
  }
  const counts = new Map();
  const attempts = new Set<string>();
  for (const { id, log, eventId, retention } of x.logs) {
    if (eventId !== undefined) {
      if (typeof eventId !== "string" || !eventId || attempts.has(eventId))
        fail();
      attempts.add(eventId);
    }
    if (
      retention !== undefined &&
      (!Number.isInteger(retention) || retention < 70 || retention > 99)
    )
      fail();
    dates(log);
    if (
      !ids.has(id) ||
      !x.cards[id] ||
      !Number.isFinite(log.review?.getTime()) ||
      ![0, 1, 2, 3].includes(log.state) ||
      ![1, 2, 3, 4].includes(log.rating)
    )
      fail();
    counts.set(id, (counts.get(id) || 0) + 1);
  }
  for (const [id, c] of Object.entries<Card>(x.cards)) {
    dates(c);
    if (
      !ids.has(id) ||
      ![0, 1, 2, 3].includes(c.state) ||
      ![
        c.due.getTime(),
        c.last_review?.getTime(),
        c.stability,
        c.difficulty,
        c.lapses,
      ].every(Number.isFinite) ||
      counts.get(id) !== c.reps
    )
      fail();
  }
  const { limit, retention, exam, theme } = x.settings;
  if (
    !Number.isInteger(limit) ||
    limit < 0 ||
    limit > 999 ||
    !Number.isInteger(retention) ||
    retention < 70 ||
    retention > 99 ||
    typeof exam !== "string" ||
    !["自動", "淺色", "深色"].includes(theme)
  )
    fail();
  const feed = x.feed;
  if (feed) {
    delete feed.credentialId;
    if (feed.privateRepo === true) {
      repository(feed.url);
      feed.auto = false;
    } else {
      rawUrl(feed.url);
      delete feed.privateRepo;
    }
    if (
      typeof feed.auto !== "boolean" ||
      typeof feed.checked !== "string" ||
      typeof feed.summary !== "string" ||
      !feed.baseline ||
      typeof feed.baseline !== "object"
    )
      fail();
  }
  return {
    name: x.name,
    words,
    holds: x.holds,
    cards: x.cards,
    logs: x.logs,
    settings: x.settings,
    feed,
  };
}
export function restore(s: string): Data {
  const x = JSON.parse(s);

  if (x.version === 1)
    return {
      ...validate({ ...x, name: "我的單字庫", feed: undefined }),
      revision: 0,
      others: [],
    };
  if (x.version !== 2 || !Array.isArray(x.others))
    throw Error("不支援的備份版本");
  const decks = [x, ...x.others].map(validate);
  if (new Set(decks.map((d) => d.name)).size !== decks.length)
    throw Error("單字庫名稱重複");
  return { ...decks[0], revision: 0, others: decks.slice(1) };
}
export function save(name: string, data: any, csv = false) {
  const body = csv
    ? "\ufeff" +
      Papa.unparse(
        data.map((w: Word) => ({
          ...w,
          ...Object.fromEntries(lists.map((k) => [k, w[k].join("|")])),
        })),
        { escapeFormulae: true },
      )
    : JSON.stringify(data, null, 2);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([body], { type: csv ? "text/csv" : "application/json" }),
  );
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
