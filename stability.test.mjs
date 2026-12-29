import assert from "node:assert/strict";
import { createServer } from "vite";
import { createEmptyCard, fsrs } from "ts-fsrs";
const server = await createServer({
  ssr: { noExternal: ["idb"] },
  plugins: [
    {
      enforce: "pre",
      name: "no-storage",
      resolveId(id) {
        if (id === "idb") return "\0idb";
      },
      load(id) {
        if (id === "\0idb") return "export function openDB(){}";
      },
    },
  ],
  server: { ws: false, middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});
try {
  const { reconcile, same, decode } =
    await server.ssrLoadModule("/snapshots.ts");
  const { empty, merge } = await server.ssrLoadModule("/model.tsx");
  const words = merge([], [{ id: "x", word: "consider", meaning: "考慮" }]);
  function make(...events) {
    const d = empty("test", words);
    for (const [eventId, seconds, rating = 3, retention = 90] of events) {
      const now = new Date(
        Date.parse("2026-02-01T10:00:00+08:00") + seconds * 1000,
      );
      const { card, log } = fsrs({
        request_retention: retention / 100,
        enable_fuzz: false,
      }).next(d.cards.x ?? createEmptyCard(now), now, rating);
      d.cards.x = card;
      d.logs.push({ id: "x", eventId, retention, log });
    }
    return decode({ schema: 1, decks: [d] });
  }
  const a = ["A1", 10],
    b = ["B1", 0],
    c = ["A2", 670];
  const base = make(a),
    local = make(a, c),
    remote = reconcile(make(), base, make(b));
  assert(same(remote, make(b, a)));
  let reason;
  const merged = reconcile(base, local, remote, false, (r) => (reason = r));
  assert(merged, reason);
  assert(same(merged, make(b, a, c)));
  assert(same(reconcile(base, remote, local), merged));
  assert(same(reconcile(base, merged, local), merged));
  const next = ["D", 900, 2, 95];
  assert(same(reconcile(local, merged, make(a, c, next)), make(b, a, c, next)));
  for (const branch of [
    make(),
    make(b, c),
    make(["A1", 11], c),
    make(["A1", 10, 2], c),
    make(["A1", 10, 3, 85], c),
    make(a, ["D", 670, 1]),
  ]) {
    assert.equal(reconcile(base, local, branch), null);
    assert.equal(reconcile(base, local, branch, true).decks.length, 2);
  }
  assert.equal(reconcile(local, base, make(a, c, next)), null);
  const removed = make();
  removed.decks[0].words = [];
  assert.equal(reconcile(base, local, removed), null);
  const legacy = [undefined, -800, 2, undefined];
  const old = (...events) => {
    const snapshot = make(legacy, ...events);
    delete snapshot.decks[0].logs[0].retention;
    return snapshot;
  };
  assert(same(reconcile(old(a), old(a, c), old(b, a)), old(b, a, c)));
  assert.equal(reconcile(old(), old(a), make(b, c)), null);
  const { difficultCard, cloze, recentRatings } = await import("./practice.ts");
  const hard = { difficulty: 8, stability: 14 };
  assert(difficultCard(hard, [1], 1));
  assert(!difficultCard(hard, [1, 3, 4, 3], 0.95));
  assert(difficultCard(hard, [3, 4, 3, 1], 1));
  assert(difficultCard({ difficulty: 2, stability: 30 }, [4, 4, 4], 0.7));
  assert.deepEqual(
    recentRatings(make(b, a, c, next).decks[0].logs).get("x"),
    [3, 3, 3, 2],
  );
  for (const [word, example, answer, prompt] of [
    ["consider", "They considered it.", "considered", "They ____ it."],
    ["study", "STUDIES and studies", "STUDIES", "____ and ____"],
    ["take care of", "We took care of it.", "took care of", "We ____ it."],
    ["run", "running now", "running", "____ now"],
    ["art", "a party; art.", "art", "a party; ____."],
    ["make", "making tea", "making", "____ tea"],
    ["stop", "stopped", "stopped", "____"],
  ])
    assert.deepEqual(cloze({ word, example }), { answer, prompt });
  for (const example of [
    "party",
    "art-based",
    "artful",
    "arts and art",
    "no match",
  ])
    assert.equal(cloze({ word: "art", example }), undefined);
  const { capacity, snapshotBytes } = await import("./capacity.ts");
  assert.deepEqual([6399999, 6400000, 8000000, 8000001].map(capacity), [
    "normal",
    "near",
    "near",
    "over",
  ]);
  assert.equal(snapshotBytes({ x: "a".repeat(7999991) }), 8000000);
  console.log(
    "PASS multi-round replay, undo and conflict copies, legacy, practice and size limits",
  );
} finally {
  await server.close();
}
