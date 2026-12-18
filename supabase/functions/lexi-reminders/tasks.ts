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
