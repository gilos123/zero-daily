import { createClient } from "npm:@supabase/supabase-js@2";
import { decodeBase64 } from "jsr:@std/encoding@1/base64";
import { compare, writeDown } from "./listen.ts";
import { clean, findCues, readWav, writeWav } from "./sound.ts";

const MODELS = ["gemini-3.8-flash-tts", "gemini-3.8-flash-lite-tts"]; // The second is used when the first is busy.
const MAX_MISSED = 0.12; // More than this means that lines were skipped or said twice.
const MAX_WORST = 0.4; // More than this means that one line was garbled.
const STYLE =
  "Warm, calm storyteller speaking natural Israeli Hebrew to one listener. Gentle and friendly, relaxed pace, soft voice, short natural pauses between sentences.";

const secretKey = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}").default;
const db = createClient(Deno.env.get("SUPABASE_URL")!, secretKey, { auth: { persistSession: false } });

async function speak(key: string, voice: string, text: string): Promise<{ bytes: Uint8Array; model: string }> {
  let problem = "";
  for (const model of MODELS) {
    const res = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      signal: AbortSignal.timeout(65_000),
      body: JSON.stringify({
        model,
        input: [{ type: "user_input", content: [{ type: "text", text, annotations: [{ type: "speech_metadata", style: STYLE }] }] }],
        response_format: { type: "audio" },
        generation_config: { speech_config: [{ voice }] },
      }),
    }).catch((error) => error as Error);
    if (res instanceof Error) {
      problem += `${model}: ${res.name}. `;
      continue;
    }
    if (!res.ok) {
      problem += `${model}: ${res.status} ${(await res.text()).slice(0, 300)}. `;
      continue;
    }
    const data = await res.json();
    const audio = (data.steps ?? [])
      .filter((s: { type: string }) => s.type === "model_output")
      .flatMap((s: { content?: { type: string; data?: string }[] }) => s.content ?? [])
      .filter((c: { type: string }) => c.type === "audio")
      .at(-1);
    if (audio?.data) return { bytes: decodeBase64(audio.data), model };
    problem += `${model}: no audio. `;
  }
  throw new Error(problem);
}

// Records one waiting row. It takes no input, so a stranger who calls it can only make it do its own work.
Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return Response.json({ error: "method" }, { status: 405 });
  const key = Deno.env.get("GEMINI_API_KEY");
  if (!key) return Response.json({ error: "not_connected" }, { status: 503 });

  const { data, error } = await db.rpc("claim_recording");
  if (error) {
    console.error("claim failed", error.message);
    return Response.json({ error: "server" }, { status: 500 });
  }
  const job = data[0];
  if (!job) return Response.json({ done: true });

  try {
    const { bytes, model } = await speak(key, job.voice, job.lines.join("\n"));
    const { samples: raw, rate } = readWav(bytes);
    const { samples, checks } = clean(raw, rate);
    if (checks.clicks || checks.ticks) throw new Error(`the sound is not clean: ${JSON.stringify(checks)}`);
    const wav = writeWav(samples, rate);
    const heard = await writeDown(key, wav);
    if (heard === null) throw new Error("nobody could listen to the recording, so it was not checked");
    const match = compare(job.lines, heard);
    if (match.missed > MAX_MISSED || match.worst > MAX_WORST) {
      throw new Error(`what is heard is different (${match.missed}, worst line ${match.worst}): ${heard}`);
    }
    const path = `${job.id}-${Date.now()}.wav`; // A new name each time, because browsers keep the old file.
    const upload = await db.storage.from("audio").upload(path, wav, {
      contentType: "audio/wav",
      cacheControl: "31536000",
      upsert: true,
    });
    if (upload.error) throw upload.error;
    const saved = await db.from("recordings").update({
      status: "ready",
      path,
      seconds: Math.round((samples.length / rate) * 10) / 10,
      cues: findCues(samples, rate, job.lines),
      checks: { ...checks, ...match, model, heard },
    }).eq("id", job.id);
    if (saved.error) throw saved.error;
    if (job.path) await db.storage.from("audio").remove([job.path]);
    return Response.json({ recorded: job.id });
  } catch (error) {
    const problem = error instanceof Error ? error.message : JSON.stringify(error);
    console.error("recording failed", job.id, problem);
    await db.from("recordings").update({ status: job.attempts >= 3 ? "failed" : "waiting", problem: problem.slice(0, 900) }).eq("id", job.id);
    return Response.json({ error: "recording" }, { status: 502 });
  }
});
