import { useState, useEffect, useRef } from "react";
import { recoveryList, recoveryRead, type Recovery } from "./model";
import { decode, type Snapshot } from "./snapshots";
import type { useCloud } from "./cloud";

export function counts(s: Snapshot) {
  return (
    s.decks.length +
    " 個詞庫 · " +
    s.decks.reduce((n, d) => n + d.words.length, 0) +
    " 個單字 · " +
    s.decks.reduce((n, d) => n + d.logs.length, 0) +
    " 筆評級"
  );
}
function time(t: number | string) {
  return new Date(t).toLocaleString("zh-TW", {
    timeZone: "Asia/Taipei",
    hour12: false,
  });
}
export function RecoveryPanel({
  cloud,
  apply,
}: {
  cloud: ReturnType<typeof useCloud>["versions"];
  apply: (s: Snapshot) => Promise<void>;
}) {
  const [items, setItems] = useState<Recovery[]>([]);
  const [remote, setRemote] = useState<
    { revision: number; saved_at: string }[]
  >([]);
  const [busy, spin] = useState(false),
    [error, warn] = useState("");
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    recoveryList()
      .then(setItems)
      .catch(() => warn("無法讀取本機備份"));
    return () => {
      mounted.current = false;
    };
  }, []);
  async function run(task: () => Promise<void>) {
    if (busy) return;
    spin(true);
    warn("");
    try {
      await task();
    } catch (e) {
      warn(String(e));
    } finally {
      spin(false);
    }
  }
  async function review(source: string, value: Snapshot) {
    if (!mounted.current) return;
    const s = decode(value);
    if (
      confirm(
        "還原 " +
          source +
          "？\n" +
          counts(s) +
          "\n將取代所有詞庫與學習進度，並保留還原前副本。已啟用同步時，變更會同步到其他裝置。",
      )
    )
      await apply(s);
  }
  return (
    <section className="recovery">
      <h3>自動備份與歷史版本</h3>
      <p>
        本機保留最近 7 個有變更日首次儲存前的進度，以及最近 3 次還原前與最近 3
        次套用雲端變更前的副本。清除網站資料會一併刪除，請定期匯出完整備份。
      </p>
      <details>
        <summary>本機備份（{items.length}）</summary>
        {items.map((v) => (
          <div className="between" key={v.key}>
            <div>
              <b>
                {v.key.startsWith("restore-")
                  ? "還原前"
                  : v.key.startsWith("sync-")
                    ? "同步前"
                    : "每日"}{" "}
                · {time(v.at)}
              </b>
              <small>
                {v.decks} 個詞庫 · {v.words} 個單字 · {v.logs} 筆評級
              </small>
            </div>
            <button
              disabled={busy}
              onClick={() =>
                run(async () => review(time(v.at), await recoveryRead(v)))
              }
            >
              還原
            </button>
          </div>
        ))}
      </details>
      {cloud && (
        <>
          <button
            disabled={busy}
            onClick={() => run(async () => setRemote(await cloud.list()))}
          >
            查看雲端版本
          </button>
          {remote.map((v) => (
            <div className="between" key={v.revision}>
              <div>
                版本 {v.revision}
                <small>{time(v.saved_at)}</small>
              </div>
              <button
                disabled={busy || cloud.syncing}
                onClick={() =>
                  run(async () =>
                    review(
                      "雲端版本 " + v.revision + " · " + time(v.saved_at),
                      await cloud.readVersion(v.revision),
                    ),
                  )
                }
              >
                預覽還原
              </button>
            </div>
          ))}
        </>
      )}
      <small>
        版本時間採臺北時區。歷史版本不包含 GitHub
        授權，同名詞庫沿用本機同步來源。
      </small>
      {busy && <p role="status">讀取中…</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
