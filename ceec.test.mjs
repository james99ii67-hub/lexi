import assert from "node:assert/strict";
import { level, related, listed, draw, daily } from "./ceec.ts";
import ref from "./ceec.json" with { type: "json" };
assert.deepEqual(
  ref.levels.map((s) => s.split(" ").length),
  [1001, 1001, 1002, 1002, 1002, 1000],
);
assert.deepEqual(
  [
    "spell",
    "Trial",
    "appeal",
    "contentment",
    "scope",
    "syrup",
    "instill",
    "rid A of B",
    "ambiguously",
  ].map(level),
  ["L1", "L2", "L3", "L4", "L5", "L6", "表外", "片語", "表外"],
);
assert.equal(related("ambiguously"), "ambiguous");
assert.equal(level("argument"), level("argue"));
const pool = Array.from({ length: 100 }, (_, i) => ({
  id: String(i),
  word:
    i < 40
      ? ref.levels[0].split(" ")[i].split("/")[0].split("(")[0]
      : "outside" + i,
}));
for (let i = 0; i < 100; i++) {
  const seed = String(i);
  for (const n of [0, 1, 5, 10, 20, 30, 60, 110]) {
    const batch = draw(pool, n, seed);
    assert.equal(new Set(batch).size, Math.min(n, 100));
    assert(
      batch.filter((w) => listed(w.word)).length >=
        Math.min(40, Math.ceil(n * 0.75)),
    );
  }
  const batch = draw(pool, 20, seed);
  const started = new Set(batch.slice(0, i % 20).map((w) => w.id));
  const cards = Object.fromEntries([...started].map((id) => [id, {}]));
  assert.deepEqual(
    daily(pool.slice().reverse(), cards, started, 20, seed),
    batch.slice(started.size),
  );
}
assert.notDeepEqual(draw(pool, 20, "today"), draw(pool, 20, "tomorrow"));
assert.equal(
  draw(pool.slice(35), 20, "few").filter((w) => listed(w.word)).length,
  5,
);
console.log(
  "PASS CEEC levels, aliases, daily rotation, persistence and quotas",
);
const prior = new Set(["98", "99", "97", "96", "95", "94"]);
const afterUpgrade = () =>
  daily(
    pool,
    Object.fromEntries([...prior].map((id) => [id, {}])),
    prior,
    20,
    "upgrade",
  );
const expected = afterUpgrade();
assert.equal(expected.length, 14);
assert(expected.every((w) => listed(w.word)));
for (const [i, w] of expected.entries()) {
  prior.add(w.id);
  assert.deepEqual(afterUpgrade(), expected.slice(i + 1));
}
