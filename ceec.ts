import reference from "./ceec.json" with { type: "json" };

export const attribution = reference.source;
export const groups = ["L1", "L2", "L3", "L4", "L5", "L6", "表外", "片語"];
const levels = new Map<string, string>();
reference.levels.forEach((line, i) => {
  for (const entry of line.toLowerCase().split(" ")) {
    for (const form of entry.split("/")) {
      const [, base, suffix] = /^([^()]+)(?:\(([^)]+)\))?$/.exec(form)!;
      // Keep the earliest official level for homographs.
      for (const key of [
        base,
        suffix === "argument" ? suffix : base + (suffix ?? ""),
      ])
        if (!levels.has(key)) levels.set(key, groups[i]);
    }
  }
});

export function level(value: string) {
  const key = value.trim().toLowerCase();
  return levels.get(key) ?? (/\s/.test(key) ? "片語" : "表外");
}

export function listed(value: string) {
  return levels.has(value.trim().toLowerCase());
}

// Only suggest a possible base. It never changes the official level or quota.
export function related(value: string) {
  const key = value.trim().toLowerCase();
  if (level(key) !== "表外") return;
  const candidates = [
    key.replace(/ically$/, "ic"),
    key.replace(/ily$/, "y"),
    key.replace(/(ly|ness|ed|ing|ment)$/, ""),
    key.replace(/ed$/, "e"),
    key.replace(/([a-z])\1(ed|ing)$/, "$1"),
    key.replace(/^(im|in|un|ir|il)/, ""),
  ];
  return candidates.find((x) => x.length >= 4 && listed(x));
}

type Item = { id: string; word: string };
// Use reproducible shuffled order across reloads and devices, independent of storage order.
function shuffled<T extends Item>(words: T[], seed: string) {
  let state = 2166136261;
  for (const c of seed) state = Math.imul(state ^ c.charCodeAt(0), 16777619);
  const result = words
    .slice()
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  for (let i = result.length - 1; i > 0; i--) {
    let x = (state = (state + 0x6d2b79f5) | 0);
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    const j = Math.floor((((x ^ (x >>> 14)) >>> 0) / 4294967296) * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function draw<T extends Item>(pool: T[], count: number, seed: string) {
  if (count <= 0) return [];
  const required = shuffled(
    pool.filter((w) => listed(w.word)),
    seed + "/listed",
  ).slice(0, Math.ceil(count * 0.75));
  const selected = new Set(required.map((w) => w.id));
  const rest = shuffled(
    pool.filter((w) => !selected.has(w.id)),
    seed + "/any",
  ).slice(0, count - required.length);
  return shuffled([...required, ...rest], seed + "/order");
}

export function daily<T extends Item>(
  words: T[],
  cards: Record<string, unknown>,
  started: Set<string>,
  limit: number,
  seed: string,
) {
  const left = limit - started.size;
  if (left <= 0) return [];
  // Reconstruct the original pool so grading a card never rerolls the rest.
  const pool = words.filter((w) => !cards[w.id] || started.has(w.id));
  const plan = draw(pool, limit, seed);
  const remaining = plan.filter((w) => !cards[w.id]);
  if (plan.length - remaining.length === started.size) return remaining;
  // Midday imports, a quota change or progress made on an earlier version.
  const done = pool.filter((w) => started.has(w.id) && listed(w.word)).length;
  // Keep the same shuffled order. Skip only excess non-listed entries.
  const required = Math.min(
    remaining.filter((w) => listed(w.word)).length,
    Math.max(0, Math.ceil(limit * 0.75) - done),
  );
  const allowance = Math.max(0, left - required);
  let outside = 0;
  return remaining
    .filter((w) => listed(w.word) || ++outside <= allowance)
    .slice(0, left);
}
