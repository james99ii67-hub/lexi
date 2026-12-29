import { Reminders, stopReminders } from "./Reminders";
import { capacity, snapshotBytes, limitBytes } from "./capacity";
import { useMemo, useState, useEffect, useRef } from "react";
import { Cloud, RefreshCw } from "lucide-react";
import { createClient, type Session } from "@supabase/supabase-js";
import { anchor, checkpoint, read, type Data } from "./model";
import {
  snapshot,
  decode,
  same,
  localize,
  reconcile,
  type Snapshot,
} from "./snapshots";
function Usage({ data, checked }: { data: Data; checked: string }) {
  const bytes = useMemo(() => snapshotBytes(snapshot(data)), [data]);
  const level = capacity(bytes);
  return (
    <>
      <p>
        本機同步快照估計 {(bytes / 1e6).toFixed(3)} MB / 8 MB（
        {((100 * bytes) / limitBytes).toFixed(1)}%）
        <br />
        上次成功同步　
        {checked ? new Date(checked).toLocaleString("zh-TW") : "尚無紀錄"}
      </p>
      {level !== "normal" && (
        <p role="alert">
          {level === "over" ? "已超過上限，無法上傳" : "快照已接近或達到上限"}
          ，請先匯出完整備份。
        </p>
      )}
    </>
  );
}

function syncError(status: number) {
  if (status === 401 || status === 403)
    return Error("請重新登入並確認帳號權限");
  if (!status) return Error("無法連線，請檢查網路");
  return Error("雲端讀寫失敗，請稍後再試");
}
const host = import.meta.env.VITE_SUPABASE_URL;
const pub = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const configured =
  /^https:\/\/[a-z0-9]+\.supabase\.co$/.test(host) &&
  /^sb_publishable_[\w-]+$/.test(pub);
const client = configured
  ? createClient(host, pub, {
      auth: {
        flowType: "pkce",
        storageKey: "lexi-v3-auth",
        detectSessionInUrl: true,
      },
    })
  : null;
export const returning = new URLSearchParams(location.search).has("code");
const blank: Snapshot = { schema: 1, decks: [] };

type Args = {
  data: Data;
  apply: (patch: Partial<Data>) => Promise<boolean>;
  paused: boolean;
  reviewing: boolean;
};
export function useCloud({ data, apply, paused, reviewing }: Args) {
  const [passwordMode, passwordLogin] = useState(true);
  const [google, enableGoogle] = useState(false);
  useEffect(() => {
    if (!client) return;
    const refresh = () =>
      fetch(host + "/auth/v1/settings", {
        headers: { apikey: pub },
        credentials: "omit",
        cache: "no-store",
        redirect: "error",
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((settings) => enableGoogle(settings?.external?.google === true))
        .catch(() => enableGoogle(false));
    refresh();
    window.addEventListener("online", refresh);
    return () => window.removeEventListener("online", refresh);
  }, []);
  const [lastSync, setLastSync] = useState("");
  const [session, login] = useState<Session | null>(null),
    [enabled, link] = useState(false),
    [message, show] = useState(""),
    [busy, spin] = useState(false),
    [conflict, warn] = useState(false),
    [sent, send] = useState("");
  const latest = useRef({ data, paused, session, apply, reviewing });
  latest.current = { data, paused, session, apply, reviewing };
  const running = useRef(false);
  const pending = useRef(false);
  const previewing = useRef(false);
  const account = session ? host + "/" + session.user.id : "";
  useEffect(() => {
    if (!client) return;
    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((_event, next) => {
      login(next);
      if (returning && next)
        window.history.replaceState({}, "", location.pathname);
    });
    return () => subscription.unsubscribe();
  }, []);
  useEffect(() => {
    let active = true;
    setLastSync("");
    link(false);
    warn(false);
    if (account)
      anchor().then((mark) => {
        if (!active) return;
        if (mark && mark.account !== account)
          show("此裝置已連結另一帳號，請登出並使用原帳號。");
        else if (mark) {
          setLastSync(mark.checked);
          link(true);
          show("正在檢查雲端進度");
        } else show("確認帳號後，啟用同步以合併這台裝置的資料。");
      });
    return () => {
      active = false;
    };
  }, [account]);
  async function run(manual = false, both = false) {
    if (!client || !session || (!enabled && !manual) || latest.current.paused)
      return;
    if (running.current || previewing.current) {
      pending.current = true;
      return;
    }
    if (!navigator.onLine) {
      show("離線中，恢復連線後再同步");
      return;
    }
    const initial = latest.current;
    const valid = () =>
      initial.data === latest.current.data &&
      !latest.current.paused &&
      latest.current.session?.user.id === session.user.id;
    running.current = true;
    spin(true);
    try {
      const mark = await anchor();
      if (mark && mark.account !== account)
        throw Error("本機已綁定其他帳號，請改用原帳號");
      if (!mark && !manual) return;
      if ((await read()).revision !== initial.data.revision)
        throw Error("另一分頁已更新，請重新整理");
      const local = snapshot(initial.data);
      const head = await client
        .from("lexi_versions")
        .select("revision")
        .eq("owner", session.user.id)
        .order("revision", { ascending: false })
        .limit(1);
      if (head.error) throw syncError(head.status);
      const revision = Number(head.data[0]?.revision ?? 0);
      if (mark && revision < mark.revision)
        throw Error("雲端版本倒退，已停止覆寫");
      let remote = blank;
      if (mark && mark.revision === revision) remote = mark.base;
      else if (revision) {
        const result = await client
          .from("lexi_versions")
          .select("payload")
          .eq("owner", session.user.id)
          .eq("revision", revision)
          .single();
        if (result.error) throw Error("雲端版本已變動，請重試");
        remote = decode(result.data.payload);
      }
      if (!valid()) return;
      if (latest.current.reviewing && revision !== mark?.revision) {
        show("偵測到其他裝置的進度，結束翻卡後合併");
        return;
      }
      if (!revision && !local.decks.length) {
        show("兩邊都還沒有資料。請先從原裝置上傳進度，再按啟用同步。");
        return;
      }
      if (
        !both &&
        !mark &&
        local.decks.length &&
        remote.decks.length &&
        !same(local, remote) &&
        !confirm("本機與雲端已有詞庫。確認合併所有詞庫？建議先完整備份。")
      )
        return;
      let detail = "";
      const merged = reconcile(
        mark?.base ?? blank,
        local,
        remote,
        both,
        (reason) => {
          detail = reason;
        },
      );
      if (!merged) {
        warn(true);
        pending.current = false;
        show(
          "兩台裝置有衝突，已暫停同步。" +
            detail +
            "。保留兩份會建立額外詞庫供你核對。",
        );
        return;
      }
      let next = revision;
      if (!same(merged, remote)) {
        if (!merged.decks.length) throw Error("無法用空白資料覆蓋雲端");
        if (snapshotBytes(merged) > limitBytes)
          throw Error("合併後快照超過 8 MB，未上傳，請先匯出完整備份");
        const saved = await client.rpc("lexi_save", {
          expected: revision,
          snapshot: merged,
        });
        if (saved.error) throw syncError(saved.status);
        if (saved.data === -1) throw Error("其他裝置剛完成同步，請再試一次");
        next = Number(saved.data);
        if (next !== revision + 1) throw Error("未能確認上傳結果");
      }
      if (!valid()) return;
      const checked = new Date().toISOString();
      const changed = !same(local, merged);
      if (changed && latest.current.reviewing) return;
      if (changed && !(await initial.apply(localize(merged, initial.data))))
        throw Error("本機寫入中，稍後再試");
      await checkpoint(
        { account, base: merged, revision: next, checked },
        initial.data.revision + Number(changed),
      );
      setLastSync(checked);
      link(true);
      warn(false);
      show(
        "已同步 · " +
          new Date(checked).toLocaleTimeString("zh-TW") +
          " · " +
          merged.decks.reduce((n, d) => n + d.words.length, 0) +
          " 個單字",
      );
    } catch (e) {
      show(
        (e instanceof Error ? e.message : "同步尚未完成") +
          "。本機資料已保留。",
      );
    } finally {
      running.current = false;
      spin(false);
      if (pending.current) {
        pending.current = false;
        if (latest.current.session?.user.id === session.user.id)
          void task.current();
      }
    }
  }
  const task = useRef(run);
  task.current = run;
  const owner = session?.user.id;
  useEffect(() => {
    if (!client || !owner || !enabled || conflict) return;
    const supabase = client;
    let timer: number | undefined;
    const channel = supabase
      .channel("lexi-versions")
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "lexi_versions",
          filter: "owner=eq." + owner,
        },
        ({ new: row }) => {
          if (row.owner !== owner || document.hidden) return;
          window.clearTimeout(timer);
          timer = window.setTimeout(async () => {
            const mark = await anchor().catch(() => undefined);
            if (
              mark?.account === account &&
              mark.revision < Number(row.revision) &&
              latest.current.session?.user.id === owner
            )
              void task.current();
          }, 250);
        },
      )
      .subscribe();
    return () => {
      window.clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [owner, account, enabled, conflict]);
  useEffect(() => {
    if (!account || !enabled || paused || conflict) return;
    const refresh = () => {
      if (!document.hidden) task.current();
    };
    const delay = setTimeout(refresh, 850);
    const repeat = setInterval(refresh, 60000);
    window.addEventListener("online", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearTimeout(delay);
      clearInterval(repeat);
      window.removeEventListener("online", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [enabled, account, paused, data.revision, conflict, reviewing]);
  async function authenticate(fn: () => Promise<{ error: unknown }>) {
    spin(true);
    show("");
    try {
      if ((await fn()).error)
        show("登入失敗，請確認帳號、密碼或驗證碼，以及登入服務設定。");
    } catch {
      show("目前無法連線，請稍後重試。");
    } finally {
      spin(false);
    }
  }
  const panel = (
    <section className="cloud">
      <h3>
        <Cloud size={21} /> 帳號與雲端同步
      </h3>
      <Usage data={data} checked={lastSync} />
      {!client ? (
        <>
          <p>
            雲端尚未啟用。要將進度移至主畫面 App，先在 Safari 完整備份，再到 App
            還原。
          </p>
          <a href="./sync.txt" target="_blank" rel="noreferrer">
            雲端設定與資料移轉說明
          </a>
        </>
      ) : session ? (
        <>
          <b>{session.user.email}</b>
          <p>
            同步全部詞庫、複習紀錄與設定。GitHub
            授權只留在原裝置。登出後本機資料仍保留。
          </p>
          <button className="primary" disabled={busy} onClick={() => run(true)}>
            <RefreshCw size={17} />
            {enabled ? "立即同步" : "啟用同步"}
          </button>
          {conflict && (
            <button disabled={busy} onClick={() => run(true, true)}>
              保留兩份
            </button>
          )}
          <button
            disabled={busy}
            onClick={() =>
              authenticate(async () => {
                try {
                  await stopReminders(client);
                } catch {
                  show("無法關閉提醒，請稍後重試或從系統設定關閉通知。");
                }
                const result = await client.auth.signOut({ scope: "local" });
                show("");
                send("");
                return result;
              })
            }
          >
            登出
          </button>
        </>
      ) : (
        <>
          <p>
            先從有進度的裝置登入，再到主畫面 App 使用相同帳號。
            {passwordMode
              ? "請使用 Lexi 的專屬帳號密碼。"
              : "若收到登入連結而沒有數字驗證碼，請改用密碼登入。"}
          </p>
          {google && (
            <button
              className="primary full"
              disabled={busy}
              onClick={() =>
                authenticate(() =>
                  client.auth.signInWithOAuth({
                    provider: "google",
                    options: {
                      redirectTo: location.origin + location.pathname,
                    },
                  }),
                )
              }
            >
              使用 Google 登入
            </button>
          )}
          <div className="sourceTabs">
            <button
              disabled={busy}
              aria-pressed={passwordMode}
              onClick={() => {
                send("");
                show("");
                passwordLogin(true);
              }}
            >
              密碼登入
            </button>
            <button
              disabled={busy}
              aria-pressed={!passwordMode}
              onClick={() => {
                show("");
                passwordLogin(false);
              }}
            >
              電子郵件驗證碼
            </button>
          </div>
          <form
            key={String(passwordMode)}
            onSubmit={(e) => {
              e.preventDefault();
              const value = String(
                new FormData(e.currentTarget).get("value"),
              ).trim();
              if (passwordMode) {
                const password = String(
                  new FormData(e.currentTarget).get("password"),
                );
                e.currentTarget.reset();
                authenticate(() =>
                  client.auth.signInWithPassword({ email: value, password }),
                );
                return;
              }
              authenticate(async () => {
                if (sent)
                  return client.auth.verifyOtp({
                    email: sent,
                    token: value,
                    type: "email",
                  });
                const result = await client.auth.signInWithOtp({
                  email: value,
                  options: { shouldCreateUser: false },
                });
                if (!result.error) send(value);
                return result;
              });
            }}
          >
            {sent && <p>請輸入寄到 {sent} 的驗證碼。</p>}
            <input
              key={sent}
              name="value"
              required
              type={sent ? "text" : "email"}
              autoComplete={sent ? "one-time-code" : "email"}
              inputMode={sent ? "numeric" : "email"}
              placeholder={sent ? "電子郵件驗證碼" : "電子郵件地址"}
            />
            {passwordMode && (
              <input
                name="password"
                type="password"
                autoComplete="current-password"
                required
                placeholder="Lexi 密碼"
              />
            )}
            <button className="primary full" disabled={busy}>
              {passwordMode ? "登入" : sent ? "驗證登入" : "寄送驗證碼"}
            </button>
            {sent && (
              <button type="button" onClick={() => send("")}>
                重新輸入信箱
              </button>
            )}
          </form>
          <a href="./sync.txt" target="_blank" rel="noreferrer">
            登入設定與資料移轉說明
          </a>
        </>
      )}
      {message && <p role="status">{message}</p>}
    </section>
  );
  const versions =
    client && enabled && session
      ? {
          account,
          syncing: busy,
          async list() {
            const { data: rows, error } = await client
              .from("lexi_versions")
              .select("revision,saved_at")
              .eq("owner", session.user.id)
              .order("revision", { ascending: false })
              .limit(10);
            if (error || !rows) throw Error("無法讀取雲端版本，請檢查連線");
            return rows as { revision: number; saved_at: string }[];
          },
          async readVersion(revision: number) {
            if (running.current || previewing.current)
              throw Error("請先等待同步完成");
            previewing.current = true;
            try {
              const mark = await anchor();
              const guard = () => {
                if (
                  running.current ||
                  latest.current.data !== data ||
                  latest.current.session?.user.id !== session.user.id ||
                  mark?.account !== account ||
                  !same(snapshot(data), mark.base)
                )
                  throw Error("請先完成同步，再重新選取版本");
              };
              guard();
              const { data: row, error } = await client
                .from("lexi_versions")
                .select("payload")
                .eq("owner", session.user.id)
                .eq("revision", revision)
                .single();
              if (error || !row) throw Error("找不到此版本，請重新載入清單");
              const current = await client
                .from("lexi_versions")
                .select("revision")
                .eq("owner", session.user.id)
                .order("revision", { ascending: false })
                .limit(1);
              guard();
              if (
                current.error ||
                current.data?.[0]?.revision !== mark?.revision
              )
                throw Error("雲端有新進度，請先同步再試");
              return row.payload as Snapshot;
            } finally {
              previewing.current = false;
              if (pending.current) {
                pending.current = false;
                window.setTimeout(() => {
                  if (latest.current.session?.user.id === session.user.id)
                    void task.current();
                }, 0);
              }
            }
          },
        }
      : null;
  return {
    versions,
    panel,
    reminders:
      client && enabled && session ? (
        <Reminders
          key={account}
          client={client}
          current={data.name}
          names={[data.name, ...data.others.map((d) => d.name)]}
        />
      ) : (
        <section>
          <h3>每日學習提醒</h3>
          <p>請先登入並啟用雲端同步，即可在此裝置設定提醒。</p>
        </section>
      ),
    signedIn: !!session,
    status: session ? (busy ? "同步中…" : message) : "",
  };
}
