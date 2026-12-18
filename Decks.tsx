import { repository, seal, unlock, download, type Box } from "./privateFeed";
import { getBox } from "./model";
import { useEffect, useRef, useState } from "react";
import {
  BookOpen,
  FolderPlus,
  LibraryBig,
  ChevronDown,
  CloudDownload,
  Check,
  X,
} from "lucide-react";
import {
  empty,
  current,
  merge,
  rawUrl,
  type Data,
  type Word,
  type Feed,
} from "./model";
import base from "./public/vocabulary.json";
import extra from "./public/core.json";
const core: Word[] = [...base, ...extra];
type Props = {
  data: Data;
  update: (p: Partial<Data>, box?: Box) => Promise<boolean>;
  close: (page: number) => void;
};
export function Decks({ data, update, close }: Props) {
  const { revision, others, name } = data;
  const first = revision === 0;
  const [panel, setPanel] = useState<"list" | "new" | "rename">(
    first ? "new" : "list",
  );
  const [seed, choose] = useState(first);
  const [title, setTitle] = useState("");
  const decks = [current(data), ...others];
  async function activate(i: number) {
    const next = decks[i];
    if (
      i === 0 ||
      (await update({
        ...next,
        holds: next.holds,
        feed: next.feed,
        others: decks.filter((d) => d !== next),
      }))
    )
      close(next.words.length ? 0 : 1);
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const next = title.trim() || (seed ? "學測核心" : "我的單字庫");
    if (decks.some((d) => d.name === next) && !first)
      return alert("請使用不同的單字庫名稱");
    if (panel === "rename") {
      if (await update({ name: next })) close(1);
      return;
    }
    if (
      await update({
        ...empty(next, seed ? core : []),
        settings: data.settings,
        others: first ? [] : decks,
      })
    )
      close(seed ? 0 : 1);
  }
  return (
    <div className="manager">
      <div className="between">
        <h2>{first ? "歡迎使用 Lexi" : "管理單字庫"}</h2>
        {!first && (
          <button aria-label="關閉" onClick={() => close(1)}>
            <X />
          </button>
        )}
      </div>
      {panel === "list" ? (
        <>
          <p>選擇今日要複習的單字庫。每個庫都有獨立的每日額度、排程和統計。</p>
          {decks.map((d, i) => (
            <button className="choice" key={d.name} onClick={() => activate(i)}>
              <LibraryBig />
              <span>
                {d.name}
                <small>
                  {d.words.length} 個單字 · 已學 {Object.keys(d.cards).length}{" "}
                  個{d.feed ? " · 已連結" : ""}
                </small>
              </span>
              {!i && <Check />}
            </button>
          ))}
          <button
            className="primary full"
            onClick={() => {
              setTitle("");
              setPanel("new");
            }}
          >
            <FolderPlus />
            建立單字庫
          </button>
          <button
            onClick={() => {
              setTitle(name);
              setPanel("rename");
            }}
          >
            重新命名目前的庫
          </button>
          {others.length > 0 && (
            <button
              onClick={async () => {
                if (
                  confirm(
                    "永久移除「" + name + "」與它的複習紀錄？建議先完整備份。",
                  ) &&
                  (await update({
                    ...others[0],
                    holds: others[0].holds,
                    feed: others[0].feed,
                    others: others.slice(1),
                  }))
                )
                  close(1);
              }}
            >
              移除目前的庫
            </button>
          )}
        </>
      ) : (
        <form onSubmit={submit}>
          {panel === "new" && (
            <>
              <p>
                先選一個起點。每天先複習到期單字，再學新字。你可以隨時新增其他單字庫。
              </p>
              {[true, false].map((v) => (
                <button
                  key={String(v)}
                  type="button"
                  aria-pressed={seed === v}
                  className="choice"
                  onClick={() => choose(v)}
                >
                  {v ? <BookOpen /> : <FolderPlus />}
                  <span>
                    {v ? "學測核心" : "空白單字庫"}
                    <small>
                      {v
                        ? "Lexi 自編 · " +
                          core.length +
                          " 個單字，含例句與搭配詞"
                        : "自行新增、匯入檔案或連結 GitHub"}
                    </small>
                  </span>
                  {seed === v && <Check />}
                </button>
              ))}
            </>
          )}
          <section>
            <label>
              單字庫名稱
              <input
                maxLength={40}
                required={panel === "rename"}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={seed ? "學測核心" : "我的單字庫"}
              />
            </label>
            <button className="primary full">
              {panel === "rename"
                ? "儲存名稱"
                : seed
                  ? "開始學習"
                  : "建立空白庫"}
            </button>
          </section>
          {!first && (
            <button type="button" onClick={() => setPanel("list")}>
              返回清單
            </button>
          )}
        </form>
      )}
      <p>
        資料保存在此瀏覽器。同一瀏覽器的使用者可查看所有詞庫。請定期到設定完整備份。
      </p>
    </div>
  );
}
export function Switch({ data, open }: { data: Data; open: () => void }) {
  return (
    <button className="switch" onClick={open}>
      <LibraryBig size={18} />
      <span>{data.name}</span>
      <ChevronDown size={17} />
    </button>
  );
}
function fingerprint({ id, createdAt, updatedAt, ...content }: Word) {
  return JSON.stringify(
    Object.keys(content)
      .sort()
      .map((k) => [k, content[k as keyof typeof content]]),
  );
}
export function integrate(words: Word[], rows: Word[], feed: Feed) {
  const baseline = { ...feed.baseline };
  let changed = 0,
    conflicts = 0;
  const merged = merge(words, rows).map((w, i) => {
    const local = words[i];
    if (w === local) return local;
    const value = fingerprint(w);
    if (local && fingerprint(local) !== value) {
      if (baseline[w.id] !== fingerprint(local)) {
        conflicts++;
        return local;
      }
      changed++;
    }
    baseline[w.id] = value;
    return local && fingerprint(local) === value ? local : w;
  });
  const summary =
    "新增 " +
    (merged.length - words.length) +
    " · 更新 " +
    changed +
    " · 保留本機差異 " +
    conflicts;
  return {
    words: merged,
    feed: { ...feed, baseline, checked: new Date().toISOString(), summary },
  };
}
export function Sync({
  data,
  update,
  library,
  paused,
}: Omit<Props, "close"> & { library: boolean; paused: boolean }) {
  const { feed } = data;
  const [personal, selectPrivate] = useState(!!feed?.privateRepo);
  const [remember, keep] = useState(!!feed?.credentialId);
  const secret = useRef<HTMLInputElement>(null);
  const owner = location.hostname.endsWith(".github.io")
    ? location.hostname.split(".")[0]
    : "";
  const suggested = owner ? owner + "/lexi-vocabulary" : "";

  const [status, msg] = useState(""),
    [busy, setBusy] = useState(false);
  const alive = useRef(true);
  const running = useRef(false),
    latest = useRef(data);
  latest.current = data;
  const blocked = useRef(paused);
  blocked.current = paused;
  async function pull(source: Feed, provided = "", persist = false) {
    if (running.current || blocked.current) return;
    const snapshot = latest.current;
    running.current = true;
    setBusy(true);
    msg("同步中…");
    const ctrl = new AbortController(),
      timer = setTimeout(() => ctrl.abort(), 15000);
    try {
      let rows, box: Box | undefined;
      if (source.privateRepo) {
        const token =
          provided ||
          (source.credentialId
            ? await unlock(source.url, await getBox(source.credentialId))
            : "");
        if (!token) throw Error("請輸入 GitHub 唯讀權杖");
        rows = await download(source.url, token, ctrl.signal);
        if (provided && persist) {
          box = await seal(source.url, token);
          source = { ...source, credentialId: crypto.randomUUID() };
        }
      } else {
        const res = await fetch(rawUrl(source.url), {
          cache: "no-store",
          credentials: "omit",
          redirect: "error",
          referrerPolicy: "no-referrer",
          signal: ctrl.signal,
        });
        if (!res.ok) throw Error("無法下載，請檢查公開網址");
        rows = await res.json();
      }
      if (!alive.current || snapshot !== latest.current || blocked.current) {
        msg("已暫停同步，請稍後重試");
        return;
      }
      const next = integrate(snapshot.words, rows, source);
      if (source.privateRepo && !source.auto) {
        next.feed.credentialId = undefined;
      }
      if (await update(next, box)) msg(next.feed.summary);
      else msg("尚未同步，請重試");
    } catch (e) {
      msg("同步失敗，本機資料已保留。" + String(e));
    } finally {
      clearTimeout(timer);
      running.current = false;
      setBusy(false);
    }
  }
  const perform = useRef(pull);
  perform.current = pull;
  useEffect(() => {
    alive.current = true;
    function refresh() {
      const src = latest.current.feed;
      if (src?.auto && !document.hidden && navigator.onLine)
        perform.current(src);
    }
    refresh();
    window.addEventListener("online", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      alive.current = false;
      window.removeEventListener("online", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  if (paused) return null;
  return (
    <>
      {status && (
        <small className="syncStatus" role="status">
          {status}
        </small>
      )}
      {library && (
        <details className="sync">
          <summary>
            <CloudDownload size={17} />{" "}
            {feed ? "管理同步來源" : "連結 GitHub 單字庫"}
          </summary>
          <div className="sourceTabs">
            <button
              aria-pressed={!personal}
              onClick={() => selectPrivate(false)}
            >
              公開 JSON
            </button>
            <button aria-pressed={personal} onClick={() => selectPrivate(true)}>
              私人儲存庫
            </button>
          </div>
          <p>只下載單字，不上傳紀錄。保留本機修改及來源移除的單字。</p>
          {feed && (
            <p>
              {new Date(feed.checked).toLocaleString("zh-TW", {
                timeZone: "Asia/Taipei",
              })}{" "}
              · {feed.summary}
            </p>
          )}
          <form
            key={String(personal) + (feed?.url || "none")}
            onSubmit={(e) => {
              e.preventDefault();
              const form = new FormData(e.currentTarget);
              try {
                const url = personal
                  ? repository(String(form.get("url")))
                  : rawUrl(String(form.get("url")));
                const provided = secret.current?.value.trim() || "";
                if (secret.current) secret.current.value = "";
                const existing =
                  personal && url === feed?.url ? feed.credentialId : undefined;
                if (personal && !provided && !existing)
                  throw Error("請輸入 GitHub 唯讀權杖");
                pull(
                  {
                    url,
                    privateRepo: personal || undefined,
                    credentialId: provided ? undefined : existing,
                    auto: personal ? remember : form.has("auto"),
                    baseline: url === feed?.url ? feed.baseline : {},
                    checked: "",
                    summary: "",
                  },
                  provided,
                  remember,
                );
              } catch (e) {
                msg(String(e));
              }
            }}
          >
            {personal ? (
              <div className="privateSource">
                <label>
                  GitHub 帳號／儲存庫
                  <input
                    name="url"
                    autoComplete="off"
                    autoCapitalize="none"
                    required
                    defaultValue={feed?.privateRepo ? feed.url : suggested}
                    placeholder="owner/repository"
                  />
                </label>
                <small>讀取 main 分支根目錄的 vocabulary.json</small>
                <p>
                  <a
                    target="_blank"
                    rel="noopener noreferrer"
                    href="https://github.com/settings/personal-access-tokens/new"
                  >
                    建立 Fine-grained 權杖 ↗
                  </a>
                  ，只選單字庫，將 Contents 設為
                  Read-only。請勿提供其他權限或將權杖傳給他人。
                </p>
                <label>
                  唯讀權杖
                  <input
                    ref={secret}
                    type="password"
                    autoComplete="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    placeholder={
                      feed?.credentialId
                        ? "留空沿用，或貼上新權杖"
                        : "只在這裡貼上權杖"
                    }
                  />
                </label>
                <label className="flex">
                  <input
                    type="checkbox"
                    checked={remember}
                    onChange={(e) => keep(e.target.checked)}
                  />
                  在此裝置記住並自動同步
                </label>
                <small>
                  只在個人裝置勾選。權杖與金鑰存於此瀏覽器，不隨備份匯出。同網域程式可使用這項授權。不勾選只同步一次。
                </small>
              </div>
            ) : (
              <>
                {" "}
                <input
                  required
                  type="url"
                  aria-label="GitHub Raw 網址"
                  name="url"
                  defaultValue={feed?.privateRepo ? "" : feed?.url}
                  placeholder="https://raw.githubusercontent.com/…/words.json"
                />
                <label className="flex">
                  <input
                    type="checkbox"
                    name="auto"
                    defaultChecked={feed?.auto ?? true}
                  />
                  開啟這個庫或回到前景時自動同步
                </label>
              </>
            )}
            <button disabled={busy} className="primary">
              儲存並同步
            </button>
            {feed && (
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  if (await update({ feed: undefined })) {
                    keep(false);
                    if (secret.current) secret.current.value = "";
                    msg("已解除連結並清除本機授權，單字仍保留");
                  }
                }}
              >
                解除連結
              </button>
            )}
          </form>
        </details>
      )}
    </>
  );
}
