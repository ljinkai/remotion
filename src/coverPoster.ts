// Keep each disclosed monetary amount together while allowing the theme to wrap.
const MONEY =
  /(?:US\$|[$€£¥￥])\s*\d[\d,]*(?:\.\d+)?\s*(?:[kKmMbB]|万|亿)?(?:\s*(?:美元|美金|欧元|英镑|人民币|元))?|\d[\d,]*(?:\.\d+)?\s*(?:万|亿|[kKmMbB])?\s*(?:美元|美金|欧元|英镑|人民币|港元|元)/g;
export const posterThemeParts = (text: string) => {
  const parts: { text: string; money: boolean }[] = [];
  let cursor = 0;
  for (const match of text.matchAll(MONEY)) {
    if (match.index > cursor)
      parts.push({ text: text.slice(cursor, match.index), money: false });
    parts.push({ text: match[0], money: true });
    cursor = match.index + match[0].length;
  }
  if (cursor < text.length)
    parts.push({ text: text.slice(cursor), money: false });
  return parts;
};
// Sentence separators become layout breaks; numeric punctuation stays intact.
export const posterThemeText = (text: string) => {
  const chars = [...text.trim()];
  return chars
    .map((char, index) => {
      if (
        /[.,，]/.test(char) &&
        /\d/.test(chars[index - 1] || "") &&
        /\d/.test(chars[index + 1] || "")
      )
        return char;
      if (/[，,；;：:]/.test(char)) return "\n";
      if (/[。.!！？?“”‘’「」『』（）()[\]《》〈〉"']/u.test(char)) return "";
      return char;
    })
    .join("")
    .replace(/[ \t]*\n[ \t]*/g, "\n")
    .replace(/\n+/g, "\n")
    .trim();
};

const units = (text: string) =>
  [...text].reduce(
    (sum, char) =>
      sum +
      (/\s/.test(char)
        ? 0.3
        : /[A-Z]/.test(char)
          ? 0.74
          : /[\x20-\x7e]/.test(char)
            ? 0.58
            : 1),
    0,
  );
export const posterThemeSize = (
  text: string,
  width: number,
  height: number,
) => {
  const parts = posterThemeParts(text);
  for (let size = 144; size >= 36; size -= 2) {
    let lines = 1,
      occupied = 0;
    for (const part of parts) {
      const tokens = part.money
        ? [part.text]
        : part.text.match(/[A-Za-z0-9]+|[^A-Za-z0-9]/g) || [];
      for (const token of tokens) {
        if (token === "\n") {
          lines++;
          occupied = 0;
          continue;
        }
        const span = (units(token) + (part.money ? 0.2 : 0)) * size;
        if (span > width) {
          lines = Infinity;
          break;
        }
        if (occupied + span > width) {
          lines++;
          occupied = 0;
        }
        occupied += span;
      }
    }
    if (lines * size * 1.14 <= height) return size;
  }
  return 36;
};
