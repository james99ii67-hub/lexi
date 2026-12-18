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
function mergeDeck(base: Deck | undefined, a: Deck, b: Deck): Deck {
  const words: Deck["words"] = [],
    cards: Deck["cards"] = {},
    logs: Deck["logs"] = [];
  const index = (d?: Deck) => new Map(d?.words.map((w) => [w.id, w]));
  const [old, left, right] = [base, a, b].map(index);
  const holds: Record<string, string> = {};
  const names = new Set<string>();
  for (const id of new Set([...left.keys(), ...right.keys()])) {
    const word = pick(old.get(id), left.get(id), right.get(id));
    // A restored backup can omit a word reviewed on the other device.
    // Resolve the history before accepting removal of that word.
    const h = pick(history(base, id), history(a, id), history(b, id));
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
  }
  logs.sort((a, b) => +a.log.review - +b.log.review);
  return {
    name: a.name,
    holds: Object.keys(holds).length ? holds : undefined,
    words,
    cards,
    logs,
    settings: pick(base?.settings, a.settings, b.settings)!,
  };
}
export function reconcile(
  base: Snapshot,
  local: Snapshot,
  remote: Snapshot,
  keepBoth = false,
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
    } catch {
      if (!keepBoth) return null;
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
