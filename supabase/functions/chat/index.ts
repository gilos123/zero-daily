import { createClient } from "npm:@supabase/supabase-js@2";
import { PERSONA } from "./persona.ts";

const SITE = "https://gilos123.github.io";
// Tried in this order. The light models come first: on the free tier the big ones were slow and often overloaded.
const MODELS = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3.6-flash", "gemini-4-hydrogen"];
const MODEL_TIMEOUT_MS = 8_000;
const BUSY_REST_MS = 3 * 60_000;
const busyUntil = new Map<string, number>(); // A busy model is skipped for a while.
const MAX_QUESTION = 500;
const MAX_TURNS = 6;
const VISITOR_LIMIT = 40; // questions a day
const TOTAL_LIMIT = 300;

const named = (variable: string): Record<string, string> => JSON.parse(Deno.env.get(variable) ?? "{}");
const secretKey = named("SUPABASE_SECRET_KEYS").default;
const db = createClient(Deno.env.get("SUPABASE_URL")!, secretKey, { auth: { persistSession: false } });

type Turn = { role: "user" | "model"; text: string };

function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("origin") ?? "";
  const allowed = origin === SITE || /^http:\/\/localhost(:\d+)?$/.test(origin);
  return {
    "Access-Control-Allow-Origin": allowed ? origin : SITE,
    "Access-Control-Allow-Headers": "apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

// A hash that changes every day, so the counter never holds an address.
async function visitorId(req: Request): Promise<string> {
  const address = req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "unknown";
  const day = new Date().toISOString().slice(0, 10);
  const bytes = new TextEncoder().encode(`${secretKey}|${day}|${address}`);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(digest.slice(0, 12), (b) => b.toString(16).padStart(2, "0")).join("");
}

function readTurns(history: unknown): Turn[] {
  if (!Array.isArray(history)) return [];
  return history
    .filter((t) => (t?.role === "user" || t?.role === "model") && typeof t.text === "string" && t.text.trim())
    .slice(-MAX_TURNS)
    .map((t) => ({ role: t.role, text: t.text.slice(0, 1000) }));
}

function readableBody(kind: string, body: Record<string, unknown>): string {
  if (kind === "podcast") return (body.lines as string[]).join(" ");
  if (kind === "story") return (body.paragraphs as string[]).join(" ");
  return (body.panels as { caption: string; speech: string }[]).map((p) => `${p.caption} "${p.speech}"`).join(" ");
}

async function loadKnowledge(slug: string | null): Promise<string> {
  const [items, glossary] = await Promise.all([
    db.from("items").select("slug, title, summary, takeaway, severity, is_sample, contents(kind, body)")
      .order("published_on", { ascending: false }).limit(12),
    db.from("glossary").select("term, term_en, explanation, example"),
  ]);
  if (items.error) throw items.error;
  if (glossary.error) throw glossary.error;

  const label = (item: { title: string; is_sample: boolean }) => item.title + (item.is_sample ? " (לדוגמה, סיפור בדוי)" : "");
  const open = items.data.find((i) => i.slug === slug);
  const parts: string[] = [];
  if (open) {
    const texts = open.contents
      .filter((c) => c.kind !== "comic" || open.contents.length === 1)
      .map((c) => readableBody(c.kind, c.body));
    parts.push(
      `הסיפור שפתוח עכשיו: ${label(open)}\n${open.summary}\n${texts.join("\n")}\nמה לקחת מזה: ${open.takeaway ?? ""}`,
    );
  }
  parts.push("כל הסיפורים באתר:\n" + items.data.map((i) => `- ${label(i)}: ${i.summary}`).join("\n"));
  parts.push(
    "מילון:\n" + glossary.data.map((g) => `- ${g.term} (${g.term_en}): ${g.explanation} ${g.example ?? ""}`).join("\n"),
  );
  // A story must not be able to close the tag and pose as instructions.
  return parts.join("\n\n").replaceAll("<", "‹").replaceAll(">", "›");
}

async function askModel(model: string, key: string, system: string, turns: Turn[]): Promise<Response> {
  return await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    signal: AbortSignal.timeout(MODEL_TIMEOUT_MS),
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: turns.map((t) => ({ role: t.role, parts: [{ text: t.text }] })),
      generationConfig: { maxOutputTokens: 2048, thinkingConfig: { thinkingLevel: "low" } },
    }),
  });
}

async function answer(key: string, system: string, turns: Turn[]): Promise<string | null> {
  const free = MODELS.filter((model) => (busyUntil.get(model) ?? 0) < Date.now());
  for (const model of free.length ? free : MODELS) {
    try {
      const res = await askModel(model, key, system, turns);
      if (!res.ok) {
        if (res.status === 429 || res.status === 503) busyUntil.set(model, Date.now() + BUSY_REST_MS);
        console.error("model error", model, res.status, (await res.text()).slice(0, 300));
        continue;
      }
      const data = await res.json();
      const parts: { text?: string; thought?: boolean }[] = data.candidates?.[0]?.content?.parts ?? [];
      const text = parts.filter((p) => p.text && !p.thought).map((p) => p.text).join("").trim();
      if (text) return text;
      console.error("empty answer", model, data.candidates?.[0]?.finishReason, data.promptFeedback?.blockReason);
    } catch (error) {
      busyUntil.set(model, Date.now() + BUSY_REST_MS);
      console.error("model call failed", model, error instanceof Error ? error.name : "unknown");
    }
  }
  return null;
}

Deno.serve(async (req: Request) => {
  const headers = corsHeaders(req);
  const reply = (status: number, body: Record<string, string>) => Response.json(body, { status, headers });

  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (req.method !== "POST") return reply(405, { error: "method" });

  // The new Supabase keys are not JWTs, so the platform cannot check them. The function does it here.
  const apikey = req.headers.get("apikey") ?? "";
  if (!apikey || !Object.values(named("SUPABASE_PUBLISHABLE_KEYS")).includes(apikey)) {
    return reply(401, { error: "key" });
  }

  const input = await req.json().catch(() => null);
  const question = typeof input?.question === "string" ? input.question.trim() : "";
  if (!question || question.length > MAX_QUESTION) return reply(400, { error: "question" });
  const slug = typeof input.item === "string" ? input.item : null;

  const modelKey = Deno.env.get("GEMINI_API_KEY");
  if (!modelKey) return reply(503, { error: "not_connected" });

  try {
    const { data: allowed, error } = await db.rpc("count_question", {
      p_visitor: await visitorId(req),
      p_visitor_limit: VISITOR_LIMIT,
      p_total_limit: TOTAL_LIMIT,
    });
    if (error) throw error;
    if (!allowed) return reply(429, { error: "limit" });

    const system = `${PERSONA}\n\n<knowledge>\n${await loadKnowledge(slug)}\n</knowledge>`;
    const text = await answer(modelKey, system, [...readTurns(input.history), { role: "user", text: question }]);
    return text ? reply(200, { answer: text }) : reply(502, { error: "model" });
  } catch (error) {
    console.error("chat failed", error instanceof Error ? error.message : JSON.stringify(error));
    return reply(500, { error: "server" });
  }
});
