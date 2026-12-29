import { createEmptyCard, fsrs, type Grade } from "ts-fsrs";
import { restore, current, type Data, type Deck } from "./model";
export type Snapshot = { schema: 1; decks: Deck[] };
export type Anchor = {
  account: string;
  revision: number;
  base: Snapshot;
  checked: string;
};

// Canonical comparison survives PostgreSQL jsonb's key ordering and JSON date roundtrips.
function sortKeys(_: string, value: unknown) {
  if (value && typeof value === "object" && !Array.isArray(value))
    return Object.fromEntries(
      Object.entries(value).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
    );
  return value;
}
export function same(a: unknown, b: unknown) {
  return JSON.stringify(a, sortKeys) === JSON.stringify(b, sortKeys);
}
function clean(d: Deck): Deck {
  const { name, settings, cards, logs, words } = d;
  return { name, settings, cards, logs, words, holds: d.holds };
}
export function snapshot(data: Data): Snapshot {
  const decks = data.revision ? [current(data), ...data.others].map(clean) : [];
  return { schema: 1, decks: decks.sort((a, b) => (a.name < b.name ? -1 : 1)) };
}
export function decode(value: Snapshot): Snapshot {
  if (value.schema !== 1 || !Array.isArray(value.decks) || !value.decks.length)
    throw Error("雲端格式不相容，已保留本機資料");
  const [first, ...others] = value.decks.map(clean);
  return snapshot({
    ...restore(JSON.stringify({ ...first, others, version: 2 })),
    revision: 1,
  });
}
export function localize(value: Snapshot, local: Data): Partial<Data> {
  const prior = [current(local), ...local.others];
  const decks = value.decks.map((d) => ({
    ...d,
    feed: prior.find((p) => p.name === d.name)?.feed,
  }));
  const active = decks.find((d) => d.name === local.name) ?? decks[0];
  return { ...active, others: decks.filter((d) => d !== active) };
}
function pick<T>(base: T, here: T, there: T): T {
  if (same(here, there) || same(there, base)) return here;
  if (same(here, base)) return there;
  throw Error("兩台裝置修改了相同資料");
}
function history(d: Deck | undefined, id: string) {
  if (!d?.cards[id]) return undefined;
  return { card: d.cards[id], logs: d.logs.filter((l) => l.id === id) };
}
type Reviews = Deck["logs"];
type Review = Reviews[number];

function sameAttempt(a: Review, b: Review) {
  if (!a.eventId || !b.eventId) return same(a, b);
  return (
    a.eventId === b.eventId &&
    a.id === b.id &&
    +a.log.review === +b.log.review &&
    a.log.rating === b.log.rating &&
    a.retention === b.retention
  );
}

function mergeHistory(
  base: Deck | undefined,
  local: Deck,
  remote: Deck,
  id: string,
  retention: number,
) {
  const prior = history(base, id);
  const a = history(local, id);
  const b = history(remote, id);
  if (same(a, b) || same(b, prior) || same(a, prior)) return pick(prior, a, b);
  if (!a || !b) throw Error("一邊移除了複習紀錄");
  const common = prior?.logs ?? [];
  // Only identified attempts may move across an earlier insertion. Preserve
  // the entire legacy prefix, whose original retention may be unknown.
  let fixed = 0;
  common.forEach((event, index) => {
    if (!event.eventId) fixed = index + 1;
  });
  const events = new Map<number, Review>();
  const identities = new Map<string, number>();
  for (const branch of [a, b]) {
    if (
      branch.logs.length <= common.length ||
      !same(branch.logs.slice(0, fixed), common.slice(0, fixed))
    )
      throw Error("複習歷史曾被修改或還原");
    let last = -Infinity;
    const present = new Set<string>();
    for (const event of branch.logs) {
      const time = +event.log.review;
      if (!(time > last)) throw Error("複習時間順序異常");
      last = time;
      if (event.eventId) {
        const known = identities.get(event.eventId);
        if (known !== undefined && known !== time)
          throw Error("同一筆評級有不同時間");
        identities.set(event.eventId, time);
        present.add(event.eventId);
      }
      const other = events.get(time);
      if (other && !sameAttempt(other, event))
        throw Error("同一時間有不同的複習紀錄");
      events.set(time, event);
    }
    for (const event of common) {
      const found = events.get(+event.log.review);
      if (
        !found ||
        !sameAttempt(found, event) ||
        (event.eventId && !present.has(event.eventId))
      )
        throw Error("複習歷史曾被修改或還原");
    }
  }
  const ordered = [...events].sort(([x], [y]) => x - y);
  const appendOnly = common.every((event, i) =>
    sameAttempt(event, ordered[i][1]),
  );
  let card = appendOnly ? prior?.card : undefined;
  const logs = appendOnly ? [...common] : [];
  for (const [time, event] of ordered.slice(logs.length)) {
    const date = new Date(time);
    const engine = fsrs({
      request_retention: (event.retention ?? retention) / 100,
      enable_fuzz: false,
    });
    const result = engine.next(
      card ?? createEmptyCard(date),
      date,
      event.log.rating as Grade,
    );
    card = result.card;
    logs.push({ ...event, log: result.log });
  }
  if (!card) throw Error("缺少複習紀錄");
  return { card, logs };
}

function mergeSettings(base: Deck | undefined, a: Deck, b: Deck) {
  const labels = {
    limit: "每日新字上限",
    retention: "目標保留率",
    theme: "外觀",
    exam: "學測日期",
  };
  const settings = { ...a.settings };
  function merge<K extends keyof typeof settings>(key: K) {
    try {
      settings[key] = pick(
        base?.settings[key],
        a.settings[key],
        b.settings[key],
      )!;
    } catch {
      throw Error("兩邊都更改了「" + labels[key] + "」");
    }
  }
  for (const key of Object.keys(labels) as (keyof typeof labels)[]) merge(key);
  return settings;
}
function mergeDeck(base: Deck | undefined, a: Deck, b: Deck): Deck {
  const words: Deck["words"] = [],
    cards: Deck["cards"] = {},
    logs: Deck["logs"] = [];
  const settings = mergeSettings(base, a, b);
  const index = (d?: Deck) => new Map(d?.words.map((w) => [w.id, w]));
  const [old, left, right] = [base, a, b].map(index);
  const holds: Record<string, string> = {};
  const names = new Set<string>();
  for (const id of new Set([...left.keys(), ...right.keys()])) {
    try {
      const word = pick(old.get(id), left.get(id), right.get(id));
      // A restored backup can omit a word reviewed on the other device.
      // Resolve the history before accepting removal of that word.
      const h = mergeHistory(base, a, b, id, settings.retention);
      const hold = pick(base?.holds?.[id], a.holds?.[id], b.holds?.[id]);
      if (hold) holds[id] = hold;
      if (!word) {
        if (h || hold) throw Error("另一台裝置已複習此單字");
        continue;
      }
      const name = word.word.toLowerCase();
      if (names.has(name)) throw Error("同字不同 ID");
      names.add(name);
      words.push(word);
      // Each FSRS state is inseparable from the exact reviews that produced it.
      if (h) {
        cards[id] = h.card;
        logs.push(...h.logs);
      }
    } catch (error) {
      const label = left.get(id)?.word ?? right.get(id)?.word ?? id;
      throw Error(
        label + " · " + (error instanceof Error ? error.message : "無法合併"),
      );
    }
  }
  const ids = logs.flatMap((e) => (e.eventId ? [e.eventId] : []));
  if (new Set(ids).size !== ids.length)
    throw Error("不同單字使用同一筆評級識別碼");
  logs.sort((a, b) => +a.log.review - +b.log.review);
  return {
    name: a.name,
    holds: Object.keys(holds).length ? holds : undefined,
    words,
    cards,
    logs,
    settings,
  };
}
export function reconcile(
  base: Snapshot,
  local: Snapshot,
  remote: Snapshot,
  keepBoth = false,
  report?: (reason: string) => void,
): Snapshot | null {
  const names = new Set([...local.decks, ...remote.decks].map((d) => d.name));
  const decks: Deck[] = [];
  for (const name of [...names]) {
    const [old, a, b] = [base, local, remote].map((s) =>
      s.decks.find((d) => d.name === name),
    );
    try {
      if (a && b && !same(a, b) && !same(old, a) && !same(old, b)) {
        decks.push(mergeDeck(old, a, b));
      } else {
        const d = pick(old, a, b);
        if (d) decks.push(d);
      }
    } catch (error) {
      if (!keepBoth) {
        report?.(
          name + " · " + (error instanceof Error ? error.message : "無法合併"),
        );
        return null;
      }
      if (b) decks.push(b);
      if (a) {
        let copy = name + "（本機副本）",
          n = 2;
        while (names.has(copy)) copy = name + "（本機副本 " + n++ + "）";
        names.add(copy);
        decks.push({ ...a, name: copy });
      }
    }
  }
  return decks.length ? decode({ schema: 1, decks }) : null;
}
