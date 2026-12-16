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
  cards: Record<string, Card>;
  logs: { id: string; log: ReviewLog }[];
  settings: typeof defaults;
};
export type Data = Personal & { words: Word[]; revision: number };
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
  return p
    ? { ...p, words }
    : {
        revision: 0,
        words: await (await fetch("./vocabulary.json")).json(),
        cards: {},
        logs: [],
        settings: defaults,
      };
}
export async function write({ words, ...p }: Data, edit: boolean) {
  const tx = db.transaction(["lexicon", "personal"], "readwrite"),
    store = tx.objectStore("personal");
  const prev = await store.get("data");
  if ((prev?.revision ?? 0) !== p.revision - 1)
    throw Error("另一個分頁已更新資料，請重新整理。");
  if (edit || !prev) await tx.objectStore("lexicon").put(words, "words");
  await store.put(p, "data");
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
  for (const row of rows) {
    const word = row.word?.trim(),
      now = new Date().toISOString();
    if (!word || !row.meaning?.trim()) throw Error("缺少 word 或 meaning");
    const i = out.findIndex((w) => w.word.toLowerCase() === word.toLowerCase()),
      j = out.findIndex((w) => w.id === row.id);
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
    if (i < 0) out.push(w);
    else out[i] = w;
  }
  return out;
}
export function restore(s: string): Data {
  const x = JSON.parse(s, (key, v) =>
    ["last_review", "due", "review"].includes(key) && typeof v === "string"
      ? new Date(v)
      : v,
  );
  const fail = () => {
    throw Error("無效的 Lexi v1 備份");
  };
  if (x.version !== 1 || !Array.isArray(x.logs) || !x.cards || !x.settings)
    fail();
  const words = merge([], x.words),
    ids = new Set(words.map((w) => w.id));
  if (
    words.length !== x.words.length ||
    x.words.some((w: Word) => !ids.has(w.id))
  )
    fail();
  const counts = new Map();
  for (const { id, log } of x.logs) {
    if (
      !ids.has(id) ||
      !x.cards[id] ||
      !Number.isFinite(log.review?.getTime()) ||
      ![1, 2, 3, 4].includes(log.rating)
    )
      fail();
    counts.set(id, (counts.get(id) || 0) + 1);
  }
  for (const [id, c] of Object.entries<Card>(x.cards)) {
    if (
      !ids.has(id) ||
      ![
        c.due.getTime(),
        c.last_review?.getTime(),
        c.stability,
        c.difficulty,
        c.lapses,
        c.state,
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
  return { ...x, words };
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
