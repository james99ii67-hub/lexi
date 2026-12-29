import { cloze, difficultCard, recentRatings } from "./practice";
import { useCloud, returning } from "./cloud";
import type { Box } from "./privateFeed";
import { markdown } from "./markdown";
import { Decks, Switch, Sync } from "./Decks";
import { Questions } from "./Questions";
import {
  attribution,
  daily,
  draw,
  groups,
  level,
  listed,
  related,
} from "./ceec";
import { useLayoutEffect, useMemo, useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import { fsrs, createEmptyCard } from "ts-fsrs";
import {
  BookOpen,
  House,
  LibraryBig,
  ChartColumn,
  Settings,
  Layers,
  Clock3,
  Volume2,
  ArrowRight,
  ChevronRight,
  ChevronDown,
  CircleUserRound,
  CalendarDays,
  CheckCircle2,
  RotateCw,
  Sparkles,
  X,
  Plus,
  Upload,
  Lightbulb,
} from "lucide-react";
import {
  read,
  write,
  day,
  merge,
  parse,
  restore,
  save,
  lists,
  type Word,
  type Data,
} from "./model";
import { snapshot, localize } from "./snapshots";
import { RecoveryPanel, counts } from "./Recovery";
import "./style.css";
import { finishLaunch } from "./launch";
const installedWorker = navigator.serviceWorker?.controller;
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  navigator.serviceWorker
    .register("./sw.js", { updateViaCache: "none" })
    .then((reg) => {
      document.addEventListener("visibilitychange", () => {
        if (!document.hidden && navigator.onLine) reg.update().catch(() => {});
      });
    })
    .catch(() => {});
}
const tabs = ["今日", "單字庫", "測驗", "統計", "設定"],
  icons = [House, LibraryBig, Layers, ChartColumn, Settings];
const grades = [1, 2, 3, 4] as const;
const initial = await read();
const fmt = (d: Date) =>
  d.toLocaleString("zh-TW", {
    timeZone: "Asia/Taipei",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
function Sound({ word }: { word: string }) {
  return (
    <button
      aria-label={"播放 " + word}
      className="sound"
      onClick={() => {
        if (!window.speechSynthesis) return alert("此裝置不支援語音");
        speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(word);
        u.lang = "en-US";
        u.rate = 0.85;
        u.onerror = (e) => {
          if (!["interrupted", "canceled"].includes(e.error))
            alert("請確認已安裝英文語音");
        };
        speechSynthesis.speak(u);
      }}
    >
      <Volume2 size={19} />
    </button>
  );
}
function LevelProgress({ words, cards }: Pick<Data, "words" | "cards">) {
  const counts = groups.map((label) => {
    const items = words.filter((w) => level(w.word) === label);
    return {
      label,
      total: items.length,
      done: items.filter((w) => cards[w.id]).length,
    };
  });
  return (
    <details className="levelProgress">
      <summary>大考中心詞彙分級</summary>
      <div className="between">
        <b>表內 {words.filter((w) => listed(w.word)).length} 筆</b>
        <small>已學 / 總數</small>
      </div>
      {counts.map(({ label, total, done }) => (
        <div className="flex levelLine" key={label}>
          <b>{label}</b>
          <progress aria-label={label} value={done} max={total || 1} />
          <span>
            {done} / {total}
          </span>
        </div>
      ))}
      <p>依官方詞條比對，重複字形取較低級別。表外字與片語仍可抽到。</p>
      <small>{attribution}</small>
    </details>
  );
}
function StatsDisclosure({
  title,
  id,
  count,
  children,
}: {
  title: string;
  id: string;
  count?: number;
  children: () => React.ReactNode;
}) {
  const [expanded, toggle] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  return (
    <div className="statsDisclosure" ref={container}>
      <h3>
        <button
          aria-expanded={expanded}
          aria-controls={id}
          onClick={() => {
            const block = container.current;
            if (expanded && block && block.getBoundingClientRect().top < 0)
              block.scrollIntoView({ block: "start" });
            toggle(!expanded);
          }}
        >
          <b>{title}</b>
          {count !== undefined && <small>{count} 個</small>}
          <span>
            {expanded ? "收起" : "展開"}
            <ChevronDown size={18} aria-hidden="true" />
          </span>
        </button>
      </h3>
      <div id={id} hidden={!expanded}>
        {expanded && children()}
      </div>
    </div>
  );
}
function SourceProgress({
  words,
  learned,
}: {
  words: Word[];
  learned: Word[];
}) {
  const sources = new Map<string, { total: number; done: number }>();

  for (const { source } of words) {
    const counts = sources.get(source) ?? { total: 0, done: 0 };
    counts.total++;
    sources.set(source, counts);
  }
  for (const { source } of learned) sources.get(source)!.done++;
  return (
    <>
      {[...sources].map(([source, counts]) => (
        <p key={source}>
          {source || "未分類"}　{counts.done} / {counts.total}
        </p>
      ))}
    </>
  );
}
function ExtraStudy({
  available,
  begin,
}: {
  available: number;
  begin: (count: number) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [count, select] = useState(String(Math.min(5, available)));
  const n = Number(count);
  return (
    <>
      <button className="primary" onClick={() => dialog.current?.showModal()}>
        <Plus size={18} />
        繼續學習新單字
      </button>
      <dialog ref={dialog} className="extraStudy" aria-labelledby="extraTitle">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!Number.isInteger(n) || n < 1 || n > available) return;
            dialog.current?.close();
            begin(n);
          }}
        >
          <div className="between">
            <h2 id="extraTitle">額外學習</h2>
            <button
              type="button"
              aria-label="取消"
              onClick={() => dialog.current?.close()}
            >
              <X />
            </button>
          </div>
          <p>還有 {available} 個新單字，這次想學幾個？</p>
          <div className="sourceTabs">
            {[5, 10, 20].map((v) => (
              <button
                type="button"
                key={v}
                disabled={v > available}
                aria-pressed={n === v}
                onClick={() => select(String(v))}
              >
                +{v}
              </button>
            ))}
          </div>
          <label>
            自訂數量
            <input
              type="number"
              inputMode="numeric"
              min={1}
              max={available}
              required
              value={count}
              onChange={(e) => select(e.target.value)}
            />
          </label>
          <p>
            評分後納入 FSRS
            排程與學習統計。中途離開會保留已評分的進度，明天的新字上限不變。
          </p>
          <button className="primary full">開始額外學習</button>
        </form>
      </dialog>
    </>
  );
}
function App() {
  useLayoutEffect(finishLaunch, []);
  const [upgrade, setUpgrade] = useState(false);
  useEffect(() => {
    if (!installedWorker) return;
    const check = () => {
      if (navigator.serviceWorker.controller !== installedWorker)
        setUpgrade(true);
    };
    check();
    navigator.serviceWorker.addEventListener("controllerchange", check);
    return () =>
      navigator.serviceWorker.removeEventListener("controllerchange", check);
  }, []);
  const updateNotice = upgrade && (
    <button className="primary full" onClick={() => location.reload()}>
      已下載新版，點此重新開啟
    </button>
  );
  const [manager, manage] = useState(false);
  const [epoch, restart] = useState(0);
  const [examTest, test] = useState(false);
  const [data, set] = useState(initial),
    [page, go] = useState(returning ? 4 : 0),
    [now, tick] = useState(new Date()),
    [query, search] = useState(""),
    [tier, setTier] = useState(""),
    [tag, filter] = useState(""),
    [active, start] = useState<Word>(),
    [back, flip] = useState(false),
    [detail, show] = useState<Word>(),
    [editing, edit] = useState(false),
    [mode, practice] = useState(""),
    [answer, type] = useState(""),
    [period, range] = useState(7);
  const lock = useRef(false);
  const [extra, setExtra] = useState<{ day: string; batch: Word[] }>();
  const { words, cards, settings: s, logs } = data;
  const today = day(now),
    history = logs.filter((l) => day(l.log.review) === today),
    done = new Set(history.map((l) => l.id)).size;
  const learned = words
    .filter((w) => cards[w.id])
    .sort((a, b) => +cards[a.id].due - +cards[b.id].due);
  const [heldOnly, filterHeld] = useState(false);
  const [last, remember] = useState<{
    word: Word;
    before?: Data["cards"][string];
    logs: Data["logs"];
    after: Data["logs"];
    batch: typeof extra;
    day: string;
  }>();
  function status(w: Word) {
    const hold = data.holds?.[w.id];
    return hold === "pause" ? "已暫停" : hold === today ? "今日隱藏" : "";
  }
  const eligible = useMemo(
    () => words.filter((w) => !status(w)),
    [words, data.holds, today],
  );
  const scheduled = learned.filter((w) => !status(w));
  const due = scheduled.filter((w) => cards[w.id].due <= now);
  const unseen = eligible.filter((w) => !cards[w.id]);
  const seed = JSON.stringify([today, data.name]);
  const fresh = useMemo(
    () =>
      daily(
        eligible,
        cards,
        new Set(
          logs
            .filter((l) => l.log.state === 0 && day(l.log.review) === today)
            .map((l) => l.id),
        ),
        s.limit,
        seed,
      ),
    [eligible, cards, logs, today, s.limit, seed],
  );
  const queue = extra
      ? extra.day === today
        ? extra.batch.filter((w) => !cards[w.id])
        : []
      : [...due, ...fresh],
    total = queue.length;
  const engine = fsrs({
    request_retention: s.retention / 100,
    enable_fuzz: false,
  });
  const recent = useMemo(() => recentRatings(logs), [logs]);
  const difficult = scheduled.filter(({ id }) =>
    difficultCard(
      cards[id],
      recent.get(id) ?? [],
      engine.get_retrievability(cards[id], now, false),
    ),
  );
  const date = new Date(today + "T12:00:00+08:00").toLocaleDateString("zh-TW", {
    month: "long",
    day: "numeric",
    weekday: "long",
    timeZone: "Asia/Taipei",
  });
  const countdown = s.exam
    ? Math.round((Date.parse(s.exam) - Date.parse(today)) / 86400000)
    : null;
  async function update(
    p: Partial<Data>,
    box?: Box,
    restoring: boolean | "sync" = false,
  ) {
    if (lock.current) {
      alert("資料儲存中，請再試一次");
      return false;
    }
    lock.current = true;
    try {
      const n = { ...data, ...p, revision: data.revision + 1 };
      await write(n, !!p.words, box, snapshot(data), restoring);
      set(n);
      return true;
    } catch (e) {
      alert(String(e));
      return false;
    } finally {
      lock.current = false;
    }
  }
  const cloud = useCloud({
    data,
    apply: (patch) => update(patch, undefined, "sync"),
    paused: !!detail || editing || examTest || manager,
    reviewing: !!active,
  });
  function open(w?: Word, m = "", session?: typeof extra) {
    setExtra(session);
    start(w);
    flip(false);
    practice(m);
    type("");
    document.querySelector("main")?.scrollTo(0, 0);
  }
  function navigate(i: number) {
    test(false);
    open();
    go(i);
    show(undefined);
    edit(false);
  }
  useEffect(() => {
    const refresh = () => tick(new Date());
    const id = setInterval(refresh, 5000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(id);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = s.theme;
  }, [s.theme]);
  useEffect(() => {
    if (active && !mode && !queue.includes(active)) navigate(0);
  }, [active, mode, today]);
  async function rate(g: (typeof grades)[number]) {
    if (!active || mode || !back) return;
    const t = new Date();
    if (day(t) !== today || !queue.includes(active)) {
      tick(t);
      navigate(0);
      return;
    }
    const { card, log } = engine.next(
      cards[active.id] || createEmptyCard(t),
      t,
      g,
    );
    const after = [
      ...logs,
      {
        id: active.id,
        log,
        eventId: crypto.randomUUID(),
        retention: s.retention,
      },
    ];
    if (
      await update({
        cards: { ...cards, [active.id]: card },
        logs: after,
      })
    ) {
      remember({
        word: active,
        before: cards[active.id],
        logs,
        after,
        day: today,
        batch: extra,
      });
      tick(t);
      const next = queue.find((w) => w !== active);
      open(next, "", next ? extra : undefined);
    }
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (!active || e.repeat || e.target instanceof HTMLInputElement) return;
      if (e.key === "Escape") navigate(page);
      if (e.code === "Space") {
        e.preventDefault();
        flip(true);
      }
      if (back)
        grades.forEach((g) => {
          if (e.key === String(g)) rate(g);
        });
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  const canUndo =
    last &&
    last.day === today &&
    logs === last.after &&
    words.includes(last.word) &&
    !status(last.word);
  const undo = canUndo && last && (
    <button
      className="undoRating"
      onClick={async () => {
        const t = new Date();
        if (day(t) !== today) {
          tick(t);
          return;
        }
        const prior = { ...cards };
        if (last.before) prior[last.word.id] = last.before;
        else delete prior[last.word.id];
        if (await update({ cards: prior, logs: last.logs })) {
          remember(undefined);
          tick(t);
          open(last.word, "", last.batch);
        }
      }}
    >
      ↶ 復原評級 · {last.word.word}
    </button>
  );
  function controls(w: Word) {
    async function hold(value?: string) {
      const holds = { ...data.holds };
      if (value) holds[w.id] = value;
      else delete holds[w.id];
      if (
        await update({ holds: Object.keys(holds).length ? holds : undefined })
      ) {
        tick(new Date());
        if (active) navigate(0);
      }
    }
    return (
      <div className="holdActions">
        {status(w) ? (
          <button onClick={() => hold()}>恢復學習</button>
        ) : (
          <>
            <button onClick={() => hold(day(new Date()))}>隱藏至明天</button>
            <button onClick={() => hold("pause")}>暫停學習</button>
          </>
        )}
      </div>
    );
  }
  async function replaceAll(next: Partial<Data>) {
    if (await update(next, undefined, true)) {
      remember(undefined);
      filterHeld(false);
      setTier("");
      search("");
      filter("");
      restart((x) => x + 1);
      navigate(0);
    }
  }
  async function load(text: string, fileName: string, backup = false) {
    try {
      if (backup) {
        const n = restore(text);
        if (
          confirm(
            counts(snapshot({ ...n, revision: 1 })) +
              "\n還原將取代所有資料並同步至已連結裝置，私人同步須重新授權。確定繼續？",
          )
        )
          await replaceAll(n);
      } else {
        const rows = /\.md$/i.test(fileName)
            ? markdown(text)
            : parse(text, /\.csv$/i.test(fileName)),
          merged = merge(words, rows);
        if (
          confirm(
            "匯入 " +
              rows.length +
              " 筆，新增 " +
              (merged.length - words.length) +
              " 個單字。同名內容以匯入檔為準，保留複習紀錄。",
          ) &&
          (await update({ words: merged }))
        ) {
          filter("");
          setTier("");
          search("");
          navigate(1);
        }
      }
    } catch (e) {
      alert(String(e));
    }
  }
  function upload(backup = false) {
    return (
      <label className="btn">
        <Upload size={17} />
        {backup ? "還原備份" : "匯入"}
        <input
          hidden
          type="file"
          accept={backup ? ".json" : ".csv,.json,.md"}
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) await load(await f.text(), f.name, backup);
          }}
        />
      </label>
    );
  }
  function rows(ws: Word[]) {
    return (
      <section className="rows">
        {ws.map((w) => (
          <div className="row" key={w.id}>
            <button
              className="entry"
              onClick={() => {
                show(w);
                edit(false);
                document.querySelector("main")?.scrollTo(0, 0);
              }}
            >
              <strong>{w.word}</strong>
              {page === 1 && (
                <span className="levelBadge">{level(w.word)}</span>
              )}
              <small>
                {w.pos}　{w.meaning}
              </small>
            </button>
            <span className={cards[w.id] ? "badge due" : "badge"}>
              {status(w) ||
                (!cards[w.id]
                  ? "新單字"
                  : cards[w.id].due <= now
                    ? "待複習"
                    : "已學習")}
            </span>
            <Sound word={w.word} />
          </div>
        ))}
        {!ws.length && <p>目前沒有符合的單字</p>}
      </section>
    );
  }
  function definition(w: Word) {
    const c = cards[w.id];
    const base = related(w.word);
    return (
      <article className="answer">
        <h3>
          <small>{w.pos}</small> {w.meaning}
        </h3>
        <small>
          大考中心 · {level(w.word)}
          {base && "　可能相關字 " + base + "（" + level(base) + "）"}
        </small>
        <blockquote>
          {w.example}
          <br />
          <small>{w.translation}</small>
        </blockquote>
        {[
          ["搭配詞", w.collocations.join("、")],
          ["同義詞", w.synonyms.join("、")],
          ["易混淆", w.confusions.join("、")],
          ["來源", w.source],
        ].map(([k, v]) => (
          <p key={k}>
            <small>{k}　</small>
            {v || "—"}
          </p>
        ))}
        {detail && c && (
          <details>
            <summary>記憶狀態與歷史</summary>
            <p>
              難度 {c.difficulty.toFixed(2)} · 穩定度 {c.stability.toFixed(2)}{" "}
              天 · 回想率 {engine.get_retrievability(c, now)}
            </p>
            <p>
              複習 {c.reps} 次 · 遺忘 {c.lapses} 次 · 下次 {fmt(c.due)}
            </p>
            {logs
              .filter((l) => l.id === w.id)
              .reverse()
              .map(({ log }, i) => (
                <p key={i}>
                  {fmt(log.review)} ·{" "}
                  {["", "Again", "Hard", "Good", "Easy"][log.rating]}
                </p>
              ))}
          </details>
        )}
      </article>
    );
  }
  const blanks = useMemo(
    () => (page === 2 ? eligible.filter((w) => cloze(w)) : []),
    [eligible, page],
  );
  const question = mode === "例句填空" && active ? cloze(active) : undefined;
  const examDate = s.exam ? new Date(s.exam + "T08:00:00+08:00") : now;
  const target = examDate > now ? examDate : now;
  const forecast = (w: Word) =>
    engine.get_retrievability(cards[w.id], target, false);
  const cram =
    mode === "考前總複習" || page === 2
      ? [
          ...scheduled.slice().sort((a, b) => forecast(a) - forecast(b)),
          ...unseen,
        ]
      : [];
  const pool =
    mode === "考前總複習"
      ? cram
      : mode === "易忘加強"
        ? difficult
        : mode === "例句填空"
          ? blanks
          : eligible;
  const spell = mode === "單字拼寫" || mode === "例句填空";
  const card = active && (
    <>
      <div className="between">
        <b>
          {mode || (extra ? "額外學習" : "今日複習")} ·{" "}
          {mode ? "自由練習" : "剩餘 " + total + " 個"}
        </b>
        <button onClick={() => navigate(page)}>
          <X />
        </button>
      </div>
      {!mode && undo}
      <section className="flash">
        <div className="center">
          <h1>
            {!back && mode === "例句填空"
              ? question?.prompt
              : !back && (mode === "中文回想英文" || spell)
                ? active.meaning
                : (question?.answer ?? active.word)}
          </h1>
          {(!question || back) && (
            <Sound word={question?.answer ?? active.word} />
          )}
        </div>
        {back ? (
          <>
            {spell && (
              <b>
                {answer.trim().replace(/\s+/g, " ").toLowerCase() ===
                (question?.answer ?? active.word).toLowerCase()
                  ? "答對了！"
                  : "你的答案：" + answer}
              </b>
            )}
            {definition(active)}
          </>
        ) : spell ? (
          <input
            autoFocus
            spellCheck={false}
            autoCorrect="off"
            autoComplete="off"
            autoCapitalize="none"
            placeholder="輸入英文單字"
            value={answer}
            onChange={(e) => type(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && flip(true)}
          />
        ) : (
          active.example &&
          mode !== "中文回想英文" && (
            <details>
              <summary>
                <Lightbulb size={16} /> 例句提示
              </summary>
              {active.example}
            </details>
          )
        )}
      </section>
      {!back ? (
        <button className="primary full" onClick={() => flip(true)}>
          顯示答案
        </button>
      ) : mode ? (
        <button
          className="primary full"
          onClick={() =>
            open(pool[(pool.indexOf(active) + 1) % pool.length], mode)
          }
        >
          下一個
        </button>
      ) : null}
      {!mode && controls(active)}
      <p className="hint">
        {mode ? "練習不改變 FSRS 排程" : "空白鍵顯示答案 · 1–4 評分"}
      </p>
    </>
  );
  const home = (
    <>
      <div className="hero">
        <div className="eyebrow">
          <span />
          今日任務
        </div>
        <h1>
          {total ? (
            <>
              {total} <em>個單字</em>
            </>
          ) : words.length ? (
            "目前已完成"
          ) : (
            "尚無單字"
          )}
        </h1>
        <div className="estimate">
          <Clock3 size={16} />
          {total
            ? "預估 " + Math.ceil(total / 4) + " 分鐘"
            : scheduled.length
              ? "下次複習 " + fmt(cards[scheduled[0].id].due)
              : words.length && !eligible.length
                ? "所有單字已暫停或隱藏"
                : words.length
                  ? "可調整每日新單字上限"
                  : "新增或匯入第一個單字"}
        </div>
        <div className="flex studyActions">
          {!total && unseen.length > 0 && (
            <ExtraStudy
              key={today + data.name + ":" + unseen.length}
              available={unseen.length}
              begin={(count) => {
                const t = new Date();
                tick(t);
                if (
                  day(t) !== today ||
                  scheduled.some((w) => cards[w.id].due <= t)
                )
                  return;
                const batch = draw(
                  unseen,
                  count,
                  seed + "/extra/" + unseen.length,
                );
                open(batch[0], "", {
                  day: today,
                  batch,
                });
              }}
            />
          )}
          <button
            className={!total && unseen.length ? "secondary" : "primary"}
            onClick={() =>
              total ? open(queue[0]) : navigate(eligible.length ? 2 : 1)
            }
          >
            {total
              ? "開始今日複習"
              : words.length && !eligible.length
                ? "管理學習狀態"
                : words.length
                  ? "自由練習"
                  : "前往匯入單字"}
            <ArrowRight size={20} />
          </button>
        </div>
      </div>
      {undo}
      <section className="metrics">
        {[RotateCw, Sparkles, CheckCircle2, BookOpen].map((I, i) => (
          <div key={i}>
            <span>
              <I size={18} />
              {["待複習", "今日新字", "今日字數", "累計字數"][i]}
            </span>
            <b>{[due.length, fresh.length, done, learned.length][i]}</b>
          </div>
        ))}
      </section>
      <div className="between">
        <h2>{total ? "今日單字" : "接下來的複習"}</h2>
        <button onClick={() => navigate(1)}>
          查看單字庫
          <ChevronRight size={16} />
        </button>
      </div>
      {rows((total ? queue : scheduled).slice(0, 5))}
    </>
  );
  const library = (
    <>
      <div className="between">
        <h2>單字庫 · {words.length}</h2>
        <div className="flex">
          {upload()}
          <button className="primary" onClick={() => edit(true)}>
            <Plus size={18} />
            新增
          </button>
        </div>
      </div>
      {(heldOnly || eligible.length < words.length) && (
        <button
          className="holdFilter"
          aria-pressed={heldOnly}
          onClick={() => filterHeld(!heldOnly)}
        >
          {heldOnly
            ? "顯示全部單字"
            : "暫停與隱藏 · " + (words.length - eligible.length)}
        </button>
      )}
      <div className="levelFilters">
        <input
          placeholder="搜尋單字或中文解釋"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        <select
          aria-label="詞彙等級"
          value={tier}
          onChange={(e) => setTier(e.target.value)}
        >
          <option value="">全部等級</option>
          <option value="表內">表內全部</option>
          {groups.map((g) => (
            <option key={g}>{g}</option>
          ))}
        </select>
        <select
          aria-label="分類"
          value={tag}
          onChange={(e) => filter(e.target.value)}
        >
          <option value="">全部分類</option>
          {[...new Set(words.flatMap((w) => w.tags))].map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
      </div>
      {!words.length && (
        <p>
          可匯入 JSON、CSV 或 Markdown 表格，每列一個單字。舊測驗分數不會轉換成
          FSRS 紀錄。
        </p>
      )}
      {rows(
        words.filter(
          (w) =>
            (!heldOnly || !!status(w)) &&
            (!tier ||
              (tier === "表內" ? listed(w.word) : level(w.word) === tier)) &&
            (!tag || w.tags.includes(tag)) &&
            (w.word + " " + w.meaning)
              .toLowerCase()
              .includes(query.toLowerCase()),
        ),
      )}
      <section>
        <button onClick={() => save("vocabulary.json", words)}>
          匯出 JSON
        </button>
        <button onClick={() => save("vocabulary.csv", words, true)}>
          匯出 CSV
        </button>
      </section>
    </>
  );
  const editor = (
    <section>
      <h2>{detail ? "編輯" : "新增"}單字</h2>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            const row = Object.fromEntries(new FormData(e.currentTarget));
            if (
              !detail &&
              words.some(
                (w) =>
                  w.word.toLowerCase() ===
                  String(row.word).trim().toLowerCase(),
              )
            )
              throw Error("單字已存在，請改用編輯");
            if (await update({ words: merge(words, [row]) })) navigate(1);
          } catch (e) {
            alert(String(e));
          }
        }}
      >
        {(
          [
            "word",
            "pos",
            "meaning",
            "example",
            "translation",
            ...lists,
            "source",
          ] as const
        ).map((k, i) => (
          <label key={k}>
            {
              [
                "英文單字",
                "詞性",
                "中文解釋",
                "英文例句",
                "中文翻譯",
                "分類",
                "同義詞",
                "易混淆單字",
                "搭配詞",
                "來源",
              ][i]
            }
            {i >= 5 && i <= 8 ? "（多項用 | 分隔）" : ""}
            <input
              name={k}
              required={i === 0 || i === 2}
              readOnly={!!detail && !i}
              defaultValue={
                detail
                  ? Array.isArray(detail[k])
                    ? (detail[k] as string[]).join("|")
                    : (detail[k] as string)
                  : ""
              }
            />
          </label>
        ))}
        <button className="primary">儲存</button>
        <button type="button" onClick={() => edit(false)}>
          取消
        </button>
      </form>
    </section>
  );
  const settings = (
    <>
      <h2>設定</h2>
      {cloud.panel}
      {cloud.reminders}
      <section>
        <form
          key={JSON.stringify(s)}
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            if (
              await update({
                settings: {
                  limit: Number(f.get("limit")),
                  retention: Number(f.get("retention")),
                  exam: String(f.get("exam")),
                  theme: String(f.get("theme")),
                },
              })
            )
              alert("已儲存設定");
          }}
        >
          <label>
            每日新單字上限
            <input
              name="limit"
              required
              type="number"
              min="0"
              max="999"
              defaultValue={s.limit}
            />
          </label>
          <label>
            目標記憶保留率（70–99%）
            <input
              name="retention"
              required
              type="number"
              min="70"
              max="99"
              defaultValue={s.retention}
            />
          </label>
          <label>
            學測日期
            <input name="exam" type="date" defaultValue={s.exam} />
          </label>
          <label>
            外觀
            <select name="theme" defaultValue={s.theme}>
              {["自動", "淺色", "深色"].map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
          <button className="primary">儲存設定</button>
        </form>
        <p>
          每日與額外新字優先抽取至少 75%
          表內字（無條件進位），不足時由其他新字補足。到期複習另計。以臺北時間午夜換日。保留率將從下次評分起生效。
        </p>
      </section>
      <section>
        <h3>本機資料</h3>
        <p>
          完整備份包含所有單字庫、同步設定與學習紀錄。備份不含 GitHub
          授權與登入憑證。換裝置或清除資料前請先備份。
        </p>
        <button
          onClick={() =>
            save(
              "lexi-" + today + ".json",
              JSON.parse(
                JSON.stringify({ ...data, version: 2 }, (k, v) =>
                  k === "credentialId" ? undefined : v,
                ),
              ),
            )
          }
        >
          完整備份
        </button>
        {upload(true)}
      </section>
      <RecoveryPanel
        key={data.revision + "-" + cloud.versions?.account}
        cloud={cloud.versions}
        apply={(v) => replaceAll(localize(v, data))}
      />
    </>
  );
  const reviews = logs.filter((l) => l.log.state !== 0);
  function bars(n: number, future = false) {
    const dates = Array.from({ length: n }, (_, i) =>
      day(new Date(+now + (future ? i + 1 : i - n + 1) * 86400000)),
    );
    const counts = dates.map((d) =>
      future
        ? learned.filter(
            (w) => data.holds?.[w.id] !== "pause" && day(cards[w.id].due) === d,
          ).length
        : logs.filter((l) => day(l.log.review) === d).length,
    );
    return (
      <div className="bars">
        {dates.map((d, i) => (
          <div key={d}>
            {counts[i]}
            <i
              style={{ height: 3 + (65 * counts[i]) / Math.max(1, ...counts) }}
            />
            {d.slice(5).replace("-", "/")}
          </div>
        ))}
      </div>
    );
  }
  const stats = (
    <>
      <h2>學習統計</h2>
      <p>
        今日已學習 {done} 個單字，評級 {history.length} 次<br />
        累計已學習 {learned.length} 個單字，評級 {logs.length} 次
      </p>
      <section>
        <div className="between">
          <h3>每日複習次數</h3>
          <button onClick={() => range(period === 7 ? 30 : 7)}>
            最近 {period} 天 ▾
          </button>
        </div>
        <p>每次正式評級都計入，含首次學習與同字重複複習。</p>
        {bars(period)}
        <h3>未來七天到期單字</h3>
        {bars(7, true)}
      </section>
      <section>
        <h3>
          累計回想成功率　
          {reviews.length
            ? Math.round(
                (100 * reviews.filter((l) => l.log.rating > 1).length) /
                  reviews.length,
              ) + "%"
            : "—"}
        </h3>
        <p>
          未學 {words.length - learned.length}　學習中{" "}
          {learned.filter((w) => cards[w.id].stability < 21).length}
          　熟練（穩定度 ≥ 21 天）
          {learned.filter((w) => cards[w.id].stability >= 21).length}
        </p>
        <LevelProgress key={"level" + data.name} words={words} cards={cards} />
        <StatsDisclosure key={data.name} title="來源進度" id="sourceList">
          {() => <SourceProgress words={words} learned={learned} />}
        </StatsDisclosure>
        <StatsDisclosure
          key={"weak-" + data.name}
          title="易忘單字"
          id="weakList"
          count={difficult.length}
        >
          {() => rows(difficult)}
        </StatsDisclosure>
      </section>
    </>
  );
  const quiz = examTest ? (
    <Questions close={() => test(false)} />
  ) : (
    <>
      <h2>測驗</h2>
      <p>自由練習不會更動正式複習紀錄。</p>
      <button className="choice" onClick={() => test(true)}>
        學測四選一
        <ChevronRight />
      </button>
      {[
        "英文回想中文",
        "中文回想英文",
        "單字拼寫",
        "例句填空",
        "易忘加強",
        "考前總複習",
      ].map((m) => (
        <button
          className="choice"
          key={m}
          onClick={() => {
            const a =
              m === "考前總複習"
                ? cram
                : m === "易忘加強"
                  ? difficult
                  : m === "例句填空"
                    ? blanks
                    : eligible;
            if (!a.length) return alert("目前沒有符合條件的單字");
            open(
              a[m === "考前總複習" ? 0 : Math.floor(Math.random() * a.length)],
              m,
            );
          }}
        >
          {m}
          <ChevronRight />
        </button>
      ))}
    </>
  );
  if (manager || !data.revision)
    return (
      <main>
        {updateNotice}
        {!data.revision && cloud.panel}
        <Decks
          data={data}
          update={update}
          close={(i) => {
            filter("");
            filterHeld(false);
            setTier("");
            search("");
            manage(false);
            navigate(i);
          }}
        />
        {!data.revision && upload(true)}
      </main>
    );
  return (
    <>
      <main>
        <header>
          <button className="brand" onClick={() => navigate(0)}>
            <BookOpen fill="currentColor" />
            Lexi
          </button>
          <div className="flex accountTools">
            <button className="exam" onClick={() => navigate(4)}>
              <CalendarDays size={16} />
              {countdown === null
                ? "設定學測日期"
                : countdown >= 0
                  ? "距學測 " + countdown + " 天"
                  : "學測已結束"}
            </button>
            {page !== 4 && !active && (
              <button className="accountButton" onClick={() => navigate(4)}>
                <CircleUserRound size={19} />
                {cloud.signedIn ? "帳號" : "登入"}
              </button>
            )}
          </div>
        </header>
        {!active && !editing && updateNotice}
        {!active && !detail && !editing && !examTest && (
          <div className="between deckbar">
            <Switch data={data} open={() => manage(true)} />
            <button onClick={() => manage(true)}>管理單字庫</button>
          </div>
        )}
        {page === 0 && !active && cloud.status && (
          <small className="syncStatus">{cloud.status}</small>
        )}
        <Sync
          key={epoch + "-" + data.name}
          data={data}
          update={update}
          library={page === 1}
          paused={!!active || !!detail || editing || examTest}
        />
        {active ? (
          card
        ) : editing ? (
          editor
        ) : detail ? (
          <section>
            <div className="between">
              <button onClick={() => show(undefined)}>‹ 返回</button>
              <button onClick={() => edit(true)}>編輯</button>
            </div>
            <h1>
              {detail.word} <Sound word={detail.word} />
            </h1>
            {controls(detail)}
            <small>
              {status(detail) ||
                "暫停後可在單字庫恢復，隱藏則於臺北時間午夜解除。"}{" "}
              · 保留原有記憶排程
            </small>
            {definition(detail)}
          </section>
        ) : (
          [
            <>
              <div className="between title">
                <h2>今日學習</h2>
                <small>{date}</small>
              </div>
              {home}
            </>,
            library,
            quiz,
            stats,
            settings,
          ][page]
        )}
      </main>
      {active && back && !mode && (
        <div className="ratings">
          {grades.map((g) => {
            const result = engine.repeat(
              cards[active.id] || createEmptyCard(now),
              now,
            )[g].card;
            return (
              <button key={g} onClick={() => rate(g)}>
                <b>{["", "Again", "Hard", "Good", "Easy"][g]}</b>
                <span>
                  {["", "完全忘記", "勉強想起", "正確想起", "非常熟悉"][g]}
                </span>
                {result.scheduled_days
                  ? result.scheduled_days + " 天"
                  : Math.round((+result.due - +now) / 60000) + " 分鐘"}
              </button>
            );
          })}
        </div>
      )}
      {!active && (
        <nav>
          <div>
            {tabs.map((t, i) => {
              const I = icons[i];
              return (
                <button
                  key={t}
                  className={i === page ? "selected" : ""}
                  onClick={() => navigate(i)}
                >
                  <I size={23} />
                  {t}
                </button>
              );
            })}
          </div>
        </nav>
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
