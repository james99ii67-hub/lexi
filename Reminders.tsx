import { useEffect, useState } from "react";
import { Bell } from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";

function supported() {
  return !!(
    window.isSecureContext &&
    navigator.serviceWorker &&
    window.PushManager &&
    window.Notification
  );
}
async function subscription() {
  const reg = await navigator.serviceWorker.getRegistration();
  return reg?.pushManager.getSubscription();
}
async function call(client: SupabaseClient, action: string, body: object = {}) {
  const { data, error } = await client.functions.invoke("lexi-reminders", {
    body: { action, ...body },
  });
  if (error || !data) throw Error("無法連線，請確認已登入並稍後重試。");
  return data;
}
export async function stopReminders(client: SupabaseClient) {
  if (!supported()) return;
  const sub = await subscription();
  if (!sub) return;
  try {
    await call(client, "off", { endpoint: sub.endpoint });
  } finally {
    await sub.unsubscribe();
  }
}
export function Reminders({
  client,
  names,
  current,
}: {
  client: SupabaseClient;
  names: string[];
  current: string;
}) {
  const [time, setTime] = useState("20:00"),
    [deck, setDeck] = useState(current);
  const [active, setActive] = useState(false),
    [busy, spin] = useState(false),
    [message, show] = useState("");
  const [key, setKey] = useState(""),
    [retry, reload] = useState(0);
  const ios =
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const install =
    ios &&
    !matchMedia("(display-mode: standalone)").matches &&
    !(navigator as Navigator & { standalone?: boolean }).standalone;
  useEffect(() => {
    if (!supported() || install) return;
    let live = true;
    async function load() {
      spin(true);
      show("");
      const sub = await subscription();
      const config = await call(client, "key");
      const status = sub
        ? await call(client, "status", { endpoint: sub.endpoint })
        : null;
      if (!live) return;
      setActive(!!status?.enabled);
      if (status?.enabled) {
        setTime(
          String(Math.floor(status.minute / 60)).padStart(2, "0") +
            ":" +
            String(status.minute % 60).padStart(2, "0"),
        );
        setDeck(status.deck);
      }
      setKey(config.publicKey);
    }
    load()
      .catch(() => {
        if (live) show("無法讀取推播設定，請確認網路連線。");
      })
      .finally(() => {
        if (live) spin(false);
      });
    return () => {
      live = false;
    };
  }, [client, retry, install]);
  async function run(action: "save" | "test" | "off") {
    if (busy) return;
    spin(true);
    show("");
    try {
      if (action === "off") {
        await stopReminders(client);
        setActive(false);
        show("已關閉此裝置的提醒。");
        return;
      }
      if (action === "save" && Notification.permission !== "granted") {
        if ((await Notification.requestPermission()) !== "granted") {
          show("尚未取得通知權限。請到系統設定的「通知」允許 Lexi 發送通知。");
          return;
        }
      }
      const reg = await navigator.serviceWorker.getRegistration();
      if (!reg?.active) throw Error("請重新開啟 Lexi 後再試。");
      let sub = await reg.pushManager.getSubscription();
      if (action === "test") {
        if (!sub) {
          setActive(false);
          show("請重新開啟提醒。");
          return;
        }
        const { result } = await call(client, "test", {
          endpoint: sub.endpoint,
        });
        if (result === "expired") {
          await sub.unsubscribe();
          setActive(false);
        }
        show(
          result === "sent"
            ? "測試已送交推播服務，請查看通知中心。"
            : result === "wait"
              ? "請隔 15 秒再測試。"
              : result === "expired"
                ? "訂閱已失效，請重新開啟提醒。"
                : "測試發送失敗，請稍後重試。",
        );
        return;
      }
      const bytes = Uint8Array.from(
        atob(key.replaceAll("-", "+").replaceAll("_", "/") + "="),
        (c) => c.charCodeAt(0),
      );
      if (!sub)
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: bytes,
        });
      const [h, m] = time.split(":").map(Number);
      await call(client, "save", {
        endpoint: sub.endpoint,
        subscription: sub.toJSON(),
        minute: h * 60 + m,
        deck,
      });
      setActive(true);
      show("已儲存，每天 " + time + " 檢查「" + deck + "」。");
    } catch (e) {
      show(
        e instanceof DOMException
          ? "無法啟用，請檢查系統通知權限與網路。"
          : "操作未完成，請檢查連線與登入狀態後重試。",
      );
    } finally {
      spin(false);
    }
  }
  return (
    <section className="reminders">
      <h3>
        <Bell size={19} />
        每日學習提醒
      </h3>
      {install ? (
        <p>
          請在 Safari 點「分享」→「加入主畫面」，再從主畫面開啟 Lexi。需要 iOS
          16.4 以上。
        </p>
      ) : !supported() ? (
        <p>此瀏覽器不支援 Web Push。iPhone 請從主畫面開啟 Lexi。</p>
      ) : (
        <>
          <p>
            依臺北時間，每天最多提醒一次。只查看所選詞庫最後同步的進度，完成就不提醒。通知會顯示待複習與新字數量。
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void run("save");
            }}
          >
            <label>
              提醒詞庫
              <select
                value={deck}
                disabled={busy}
                onChange={(e) => setDeck(e.target.value)}
              >
                {!names.includes(deck) && (
                  <option disabled value={deck}>
                    請重新選擇詞庫
                  </option>
                )}
                {names.map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>
            <label>
              提醒時間
              <input
                type="time"
                required
                value={time}
                disabled={busy}
                onChange={(e) => setTime(e.target.value)}
              />
            </label>
            <button
              className="primary full"
              disabled={busy || !key || !names.includes(deck)}
            >
              {active ? "儲存提醒設定" : "開啟每日提醒"}
            </button>
          </form>
          {!busy && !key && (
            <button onClick={() => reload((x) => x + 1)}>重新讀取</button>
          )}
          {active && (
            <div className="between">
              <button disabled={busy} onClick={() => run("test")}>
                發送測試通知
              </button>
              <button disabled={busy} onClick={() => run("off")}>
                關閉提醒
              </button>
            </div>
          )}
          {message && <p role="status">{message}</p>}
        </>
      )}
    </section>
  );
}
