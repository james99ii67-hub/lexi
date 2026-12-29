export const limitBytes = 8_000_000;
export function capacity(bytes: number) {
  return bytes > limitBytes
    ? "over"
    : bytes >= limitBytes * 0.8
      ? "near"
      : "normal";
}

// jsonb::text inserts one space after each structural comma/colon and
// expands exponential notation. Leave punctuation inside strings alone.
export function snapshotBytes(value: unknown) {
  const json = JSON.stringify(value);
  let bytes = new TextEncoder().encode(json).length;
  let quoted = false;
  for (let i = 0; i < json.length; i++) {
    const ch = json[i];
    if (ch === '"') quoted = !quoted;
    else if (quoted) {
      if (ch === "\\") i++;
    } else if (ch === "," || ch === ":") bytes++;
    else if (ch === "e" && /[+-]/.test(json[i + 1])) {
      const exponent = parseInt(json.slice(i + 1, i + 6), 10);
      const digits = json.slice(0, i).match(/[\d.]+$/)![0];
      const expanded =
        exponent < 0
          ? 1 - exponent + digits.replace(".", "").length
          : exponent + 1;
      bytes +=
        expanded -
        digits.length -
        1 -
        String(exponent).length -
        Number(exponent > 0);
    }
  }
  return bytes;
}
