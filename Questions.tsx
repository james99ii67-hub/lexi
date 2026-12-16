import { useState } from "react";
const bank = [
  [
    "After the typhoon, the only bridge to the village was closed. Rescue workers had to find another way to ____ residents with food and water.",
    "provide",
    "offer",
    "deliver",
    "present",
    "provide someone with something 表示提供某人某物。offer 的常用句型是 offer someone something。",
  ],
  [
    "Although the two plans cost almost the same, they differ in one ____: only the second includes weekend service.",
    "respect",
    "proposal",
    "decision",
    "purpose",
    "in one respect 指「在某一方面」，此處 respect 是名詞。",
  ],
  [
    "Since the museum allows only ten visitors at a time, you should ____ a place online before you go.",
    "reserve",
    "preserve",
    "conserve",
    "observe",
    "reserve a place 指預約名額。preserve 和 conserve 偏向保存、保護。",
  ],
  [
    "The new library was built on the site of an old factory. To ____ a link with the past, the architect kept the original brick chimney.",
    "maintain",
    "interrupt",
    "conceal",
    "weaken",
    "保留煙囪是為了維繫與過去的連結，故選 maintain。",
  ],
  [
    "The school has agreed to ____ the cost of transportation, so students only need to pay for their meals.",
    "cover",
    "hide",
    "wrap",
    "shelter",
    "cover 在這裡表示支付、負擔費用。",
  ],
  [
    "With no direct ____ that the chemicals caused the illness, the scientists were careful not to draw a conclusion.",
    "evidence",
    "permission",
    "equipment",
    "instruction",
    "direct evidence 指直接證據，呼應科學家不願貿然下結論。",
  ],
  [
    "During the drought, residents were asked to take shorter showers in order to ____ water.",
    "conserve",
    "reserve",
    "deserve",
    "observe",
    "縮短淋浴時間是為了節約用水，conserve 指避免浪費資源。",
  ],
  [
    "The train was delayed for an hour, but the station made no announcement to ____ the passengers of the change.",
    "inform",
    "explain",
    "mention",
    "describe",
    "inform someone of something 表示告知某人某事。",
  ],
];
export function Questions({ close }: { close: () => void }) {
  const [ids, set] = useState(bank.map((_, i) => i)),
    [n, next] = useState(0),
    [wrong, miss] = useState<number[]>([]),
    [pick, choose] = useState(0);
  if (n === ids.length)
    return (
      <section>
        <h2>
          答對 {n - wrong.length} / {n} 題
        </h2>
        {!!wrong.length && (
          <button
            onClick={() => {
              set(wrong);
              next(0);
              miss([]);
            }}
          >
            重練錯題
          </button>
        )}
        <button onClick={close}>返回測驗</button>
      </section>
    );
  const q = bank[ids[n]],
    orders = [
      [3, 1, 4, 2],
      [2, 4, 3, 1],
      [1, 4, 2, 3],
      [4, 3, 1, 2],
    ];
  return (
    <section>
      <div className="between">
        <b>
          學測四選一 · {n + 1} / {ids.length}
        </b>
        <button onClick={close}>離開</button>
      </div>
      <h3 style={{ lineHeight: 1.65 }}>{q[0]}</h3>
      {orders[ids[n] % 4].map((k, i) => (
        <button
          className="choice"
          key={k}
          disabled={!!pick}
          onClick={() => {
            choose(k);
            if (k !== 1) miss([...wrong, ids[n]]);
          }}
        >
          {"ABCD"[i]}. {q[k]}{" "}
          {pick ? (k === 1 ? "✓" : pick === k ? "✗" : "") : ""}
        </button>
      ))}
      {pick > 0 && (
        <>
          <p>{q[5]}</p>
          <button
            className="primary"
            onClick={() => {
              choose(0);
              next(n + 1);
            }}
          >
            繼續
          </button>
        </>
      )}
    </section>
  );
}
