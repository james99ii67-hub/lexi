// One entry per row. Skip unrelated tables and never infer reviews from scores.
export function markdown(text: string) {
  const cells = (s: string) =>
    s
      .trim()
      .replace(/^\||\|$/g, "")
      .split(/(?<!\\)\|/)
      .map((x) =>
        x
          .replaceAll("\\|", "|")
          .replaceAll("**", "")
          .replace(/<br\s*\/?>/gi, "；")
          .trim(),
      );
  const lines = text.split(/\r?\n/);
  const rows: Record<string, string>[] = [];
  for (let i = 0; i < lines.length - 1; i++) {
    if (
      !lines[i].includes("|") ||
      !cells(lines[i + 1]).every((v) => /^:?-{2,}:?$/.test(v))
    )
      continue;
    const header = cells(lines[i]);
    const column = (names: string) =>
      header.findIndex((x) => names.split("|").includes(x));
    const word = column("單字|片語|英文單字|單字／片語|單字/片語|word");
    const meaning = column(
      "詞性與意思|詞性及意思|詞性與中文意思|中文意思|中文解釋|意思|解釋|meaning",
    );
    if (word < 0 || meaning < 0) continue;
    i++;
    while (lines[i + 1]?.includes("|")) {
      const values = cells(lines[++i]);
      if (values.length !== header.length || !values[word] || !values[meaning])
        throw Error("請檢查 Markdown 第 " + (i + 1) + " 行");
      const pos = values[meaning].match(
        /^(?:(?:adj|adv|vt|vi|n|v|prep|pron|conj|phr)\.\s*)+/i,
      )?.[0];
      const row: Record<string, string> = {
        word: values[word],
        meaning: values[meaning].slice(pos?.length || 0).trim(),
      };
      if (pos) row.pos = pos.trim();
      for (const [k, names] of Object.entries({
        pos: "詞性|pos",
        example: "英文例句|例句|example",
        translation: "例句翻譯|中文翻譯|translation",
        source: "題目來源|來源|source",
        collocations: "常見搭配|常見搭配詞|搭配詞|collocations",
        synonyms: "近義詞辨析|同義詞|synonyms",
        confusions: "易混淆單字|易混淆|confusions",
        tags: "標籤|分類|tags",
      })) {
        const v = values[column(names)];
        if (v && v !== "—") row[k] = v;
      }
      const date = values[column("收錄日期|建立日期")]?.match(
        /^(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})$/,
      );
      if (date)
        row.createdAt = new Date(
          Date.UTC(+date[1], +date[2] - 1, +date[3]),
        ).toISOString();
      rows.push(row);
    }
  }
  if (!rows.length)
    throw Error(
      "找不到單字表格，請確認每列一個單字，含「單字」和「詞性與意思」欄位。",
    );
  return rows;
}
