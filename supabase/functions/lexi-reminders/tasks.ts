type Deck = {
  words: { id: string }[];
  settings: { limit: number };
  cards: Record<string, { due: string }>;
  holds?: Record<string, string>;
  logs: { id: string; log: { state: number; review: string } }[];
};
const day = (ms: number) =>
  new Date(ms + 8 * 3600000).toISOString().slice(0, 10);
export function pending(deck: Deck, now = Date.now()) {
  const today = day(now);
  let due = 0,
    unseen = 0;
  for (const { id } of deck.words) {
    const hold = deck.holds?.[id];
    if (hold === "pause" || hold === today) continue;
    if (!deck.cards[id]) unseen++;
    else if (Date.parse(deck.cards[id].due) <= now) due++;
  }
  const started = new Set(
    deck.logs
      .filter(
        ({ log }) => log.state === 0 && day(Date.parse(log.review)) === today,
      )
      .map((l) => l.id),
  );
  const fresh = Math.min(
    unseen,
    Math.max(0, deck.settings.limit - started.size),
  );
  return due + fresh ? { due, fresh, day: today } : null;
}
export function allowed(endpoint: string) {
  try {
    const url = new URL(endpoint);
    return (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.port &&
      !url.hash &&
      url.pathname.length > 1 &&
      ([
        "web.push.apple.com",
        "fcm.googleapis.com",
        "updates.push.services.mozilla.com",
      ].includes(url.hostname) ||
        url.hostname.endsWith(".notify.windows.com") ||
        url.hostname.endsWith(".push.apple.com"))
    );
  } catch {
    return false;
  }
}

// Retry inside a single SQL claim. Never release handled after an ambiguous send.
export async function deliver(
  send: () => Promise<Response>,
  date: string,
  now = Date.now,
  wait = (ms: number) =>
    new Promise<void>((resolve) => setTimeout(resolve, ms)),
) {
  const deadline = now() + 30_000;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (day(now()) !== date || now() + 8000 > deadline) break;
    const response = await send().catch(() => null);
    if (response) {
      await response.body?.cancel().catch(() => {});
      if (response.ok) return "sent";
      if ([404, 410].includes(response.status)) return "expired";
      if (![408, 429].includes(response.status) && response.status < 500) break;
    }
    if (attempt === 2) break;
    const after = response?.headers.get("Retry-After");
    let delay = 1000 * 2 ** attempt;
    if (after) {
      const requested = /^\d+$/.test(after)
        ? Number(after) * 1000
        : Date.parse(after) - now();
      if (Number.isFinite(requested)) delay = Math.max(delay, requested);
    }
    if (now() + delay + 8000 > deadline || day(now() + delay) !== date) break;
    await wait(delay);
  }
  return "failed";
}
