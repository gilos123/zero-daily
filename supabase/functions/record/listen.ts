// Checks a recording by writing down what is heard in it, and comparing that with the script.
import { encodeBase64 } from "jsr:@std/encoding@1/base64";

const MODELS = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"];
const PROMPT =
  "Write down exactly what is said in this Hebrew recording, word for word, in Hebrew letters without nikud. If something is said twice, write it twice. Do not correct mistakes. Output only the words.";

const words = (text: string) =>
  text.replace(/[\u0591-\u05c7]/g, "").replace(/[^\u05d0-\u05eaa-zA-Z0-9\s]/g, " ").split(/\s+/).filter(Boolean);

// Hebrew spelling varies in these letters, as in "ניהול" and "נהול".
const loose = (word: string) => (word.length > 2 ? word.replace(/[וי]/g, "") : word);

// How far what is heard is from the script. `missed` is the share of words that are missing, added or different.
// `worst` is the same share in the worst single line, because one garbled sentence hides in a long recording.
export function compare(lines: string[], heard: string): { missed: number; worst: number } {
  const script = lines.flatMap((line, n) => words(line).map((word) => ({ word: loose(word), line: n })));
  const b = words(heard).map(loose);
  const table = [[0, ...b.map((_, j) => j + 1)]];
  script.forEach(({ word }, i) => {
    const row = [i + 1];
    b.forEach((other, j) => row.push(Math.min(table[i][j + 1] + 1, row[j] + 1, table[i][j] + (word === other ? 0 : 1))));
    table.push(row);
  });

  const wrong = lines.map(() => 0);
  for (let i = script.length, j = b.length; i > 0 || j > 0;) {
    const line = script[Math.max(i - 1, 0)].line;
    const same = i > 0 && j > 0 && script[i - 1].word === b[j - 1];
    if (!same) wrong[line]++;
    if (i > 0 && j > 0 && table[i][j] === table[i - 1][j - 1] + (same ? 0 : 1)) i--, j--;
    else if (j > 0 && table[i][j] === table[i][j - 1] + 1) j--;
    else i--;
  }
  const round = (share: number) => Math.round(share * 100) / 100;
  return {
    missed: round(table[script.length][b.length] / script.length),
    // In a very short line, one word that is spelled differently is not a sign of a problem.
    worst: round(Math.max(...lines.map((line, n) => wrong[n] / Math.max(4, words(line).length)))),
  };
}

export async function writeDown(key: string, wav: Uint8Array): Promise<string | null> {
  const body = JSON.stringify({
    contents: [{ role: "user", parts: [{ inlineData: { mimeType: "audio/wav", data: encodeBase64(wav) } }, { text: PROMPT }] }],
  });
  for (const model of MODELS) {
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        signal: AbortSignal.timeout(30_000),
        body,
      });
      if (!res.ok) {
        console.error("listening failed", model, res.status);
        continue;
      }
      const parts: { text?: string; thought?: boolean }[] = (await res.json()).candidates?.[0]?.content?.parts ?? [];
      const text = parts.filter((p) => p.text && !p.thought).map((p) => p.text).join("").trim();
      if (text) return text;
    } catch (error) {
      console.error("listening failed", model, error instanceof Error ? error.name : "unknown");
    }
  }
  return null;
}
