import type { Personal, Word } from "./model";

export function recentRatings(logs: Personal["logs"]) {
  const ratings = new Map<string, number[]>();
  for (const { id, log } of logs) {
    const recent = ratings.get(id) ?? [];
    recent.push(log.rating);
    if (recent.length > 4) recent.shift();
    ratings.set(id, recent);
  }
  return ratings;
}

export function difficultCard(
  card: Pick<Personal["cards"][string], "difficulty" | "stability">,
  ratings: number[],
  recall: number,
) {
  const strong = ratings.length >= 3 && ratings.slice(-3).every((n) => n >= 3);
  if (strong && recall >= 0.9) return false;
  return (
    ratings.includes(1) ||
    ratings.filter((n) => n === 2).length >= 2 ||
    recall < 0.8 ||
    (card.difficulty >= 7 && (card.stability < 21 || recall < 0.9))
  );
}

const irregular = new Map(
  Object.entries({
    be: "am is are was were been being",
    go: "goes went gone going",
    do: "does did done doing",
    have: "has had having",
    make: "makes made making",
    take: "takes took taken taking",
    give: "gives gave given giving",
    get: "gets got gotten getting",
    come: "comes came coming",
    run: "runs ran running",
    see: "sees saw seen seeing",
    write: "writes wrote written writing",
    eat: "eats ate eaten eating",
    keep: "keeps kept keeping",
    find: "finds found finding",
    think: "thinks thought thinking",
    buy: "buys bought buying",
    bring: "brings brought bringing",
    teach: "teaches taught teaching",
    speak: "speaks spoke spoken speaking",
    child: "children",
    person: "people",
    man: "men",
    woman: "women",
    mouse: "mice",
    leave: "leaves left leaving",
  }),
);
function forms(word: string) {
  const special = irregular.get(word);
  if (special) return [word, ...special.split(" ")];
  if (!/^[a-z]{2,}$/.test(word)) return [word];
  const y = /[^aeiou]y$/.test(word);
  const stem = word.slice(0, -1);
  const plural = y
    ? stem + "ies"
    : word + (/(s|x|z|ch|sh)$/.test(word) ? "es" : "s");
  if (word.endsWith("e"))
    return [
      word,
      plural,
      word + "d",
      (/ie$/.test(word)
        ? word.slice(0, -2) + "y"
        : /ee$/.test(word)
          ? word
          : stem) + "ing",
    ];
  const double =
    /^[^aeiou]*[aeiou][b-dfgklmnpr-tz]$/.test(word) ||
    /^(admit|prefer|refer|occur|begin|permit|regret|control)$/.test(word);
  const root = double ? word + word.at(-1) : word;
  return [word, plural, y ? stem + "ied" : root + "ed", root + "ing"];
}

export function cloze({ word, example }: Pick<Word, "word" | "example">) {
  if (!example || !word.trim()) return;
  const parts = word.toLowerCase().trim().split(/\s+/);
  const choices = new Set([parts.join(" ")]);
  for (const i of new Set([0, parts.length - 1])) {
    for (const form of forms(parts[i]))
      choices.add(parts.map((part, j) => (j === i ? form : part)).join(" "));
  }
  const tokens = [
    ...example.matchAll(/[\p{L}\p{N}_]+(?:[-'’][\p{L}\p{N}_]+)*/gu),
  ];
  let answer = "",
    prompt = "",
    end = 0;
  for (let i = 0; i + parts.length <= tokens.length; i++) {
    const start = tokens[i].index!;
    const last = tokens[i + parts.length - 1];
    const stop = last.index! + last[0].length;
    const found = example.slice(start, stop).replace(/\s+/g, " ");
    if (!choices.has(found.toLowerCase())) continue;
    if (answer && answer.toLowerCase() !== found.toLowerCase()) return;
    answer ||= found;
    prompt += example.slice(end, start) + "____";
    end = stop;
    i += parts.length - 1;
  }
  if (answer) return { answer, prompt: prompt + example.slice(end) };
}
