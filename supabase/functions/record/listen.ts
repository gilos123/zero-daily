// Checks a recording by writing down what is heard in it, and comparing that with the script.
import { encodeBase64 } from "jsr:@std/encoding@1/base64";

const MODELS = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"];
const PROMPT =
  "Write down exactly what is said in this Hebrew recording, word for word, in Hebrew letters without nikud. If something is said twice, write it twice. Do not correct mistakes. Output only the words.";

const words = (text: string) =>
  text.replace(/[\u0591-\u05c7]/g, "").replace(/[^\u05d0-\u05eaa-zA-Z0-9\s]/g, " ").split(/\s+/).filter(Boolean);

// Hebrew spelling varies in these letters, as in "ניהול" and "נהול".
const loose = (word: string) => (word.length > 2 ? word.replace(/[וי]/g, "") : word);

// The share of words that are missing, added or different.
export function difference(script: string, heard: string): number {
  const a = words(script).map(loose);
  const b = words(heard).map(loose);
  let row = b.map((_, i) => i + 1);
  row.unshift(0);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next.push(Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)));
    }
    row = next;
  }
  return Math.round((row[b.length] / a.length) * 100) / 100;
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
