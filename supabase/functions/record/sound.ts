// Turns the model's speech into one clean file: no clicks, no sudden starts or ends.

const PEAK = 0.7; // About -3 dB, so that nothing is ever cut at the top.

export type Checks = { peak: number; clipped: number; clicks: number; ticks: number; ticksBefore: number; longestPause: number };

export function readWav(bytes: Uint8Array): { samples: Float32Array; rate: number } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (at: number) => String.fromCharCode(...bytes.subarray(at, at + 4));
  if (tag(0) !== "RIFF" || tag(8) !== "WAVE") throw new Error("not a WAV file");
  let rate = 0;
  for (let at = 12; at + 8 <= bytes.length;) {
    const size = view.getUint32(at + 4, true);
    if (tag(at) === "fmt ") {
      if (view.getUint16(at + 8, true) !== 1 || view.getUint16(at + 10, true) !== 1 || view.getUint16(at + 22, true) !== 16) {
        throw new Error("expected 16 bit mono");
      }
      rate = view.getUint32(at + 12, true);
    } else if (tag(at) === "data") {
      // Streamed files may state a size that is larger than the file.
      const count = Math.floor(Math.min(size, bytes.length - at - 8) / 2);
      const samples = new Float32Array(count);
      for (let i = 0; i < count; i++) samples[i] = view.getInt16(at + 8 + i * 2, true) / 32768;
      return { samples, rate };
    }
    at += 8 + size + (size % 2);
  }
  throw new Error("no sound in the file");
}

export function writeWav(samples: Float32Array, rate: number): Uint8Array {
  const bytes = new Uint8Array(44 + samples.length * 2);
  const view = new DataView(bytes.buffer);
  const tag = (at: number, text: string) => [...text].forEach((c, i) => (bytes[at + i] = c.charCodeAt(0)));
  tag(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  tag(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  tag(36, "data");
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) view.setInt16(44 + i * 2, Math.round(samples[i] * 32767), true);
  return bytes;
}

// The loudness of every 10 ms.
export function loudness(samples: Float32Array, rate: number): Float32Array {
  const size = Math.round(rate / 100);
  const frames = new Float32Array(Math.floor(samples.length / size));
  for (let f = 0; f < frames.length; f++) {
    let sum = 0;
    for (let i = f * size; i < (f + 1) * size; i++) sum += samples[i] * samples[i];
    frames[f] = Math.sqrt(sum / size);
  }
  return frames;
}

// A click is a jump of a few samples that is far larger than everything within 4 ms around it.
export function findClicks(samples: Float32Array, rate: number): number[] {
  const bend = (i: number) => Math.abs(samples[i - 1] - 2 * samples[i] + samples[i + 1]);
  const near = Math.round(rate * 0.004);
  const skip = 3; // The samples of the click itself.
  const clicks: number[] = [];
  for (let i = near + 1; i < samples.length - near - 1; i++) {
    const height = bend(i);
    if (height < 0.02) continue;
    let around = 0;
    for (let d = skip; d <= near; d++) around = Math.max(around, bend(i - d), bend(i + d));
    if (height > around * 6) {
      clicks.push(i);
      i += near;
    }
  }
  return clicks;
}

// Draws a straight line over a click.
function repair(samples: Float32Array, at: number) {
  const from = at - 4;
  const to = at + 4;
  for (let i = from + 1; i < to; i++) samples[i] = samples[from] + ((samples[to] - samples[from]) * (i - from)) / (to - from);
}

// The largest sample in every 5 ms, and how loud the 80 ms before and after it are.
function surroundings(samples: Float32Array, rate: number) {
  const size = Math.round(rate / 200);
  const count = Math.ceil(samples.length / size);
  const peaks = new Float32Array(count);
  const energy = new Float64Array(count + 1); // Running total.
  for (let f = 0; f < count; f++) {
    let sum = 0;
    for (let i = f * size; i < Math.min(samples.length, (f + 1) * size); i++) {
      sum += samples[i] * samples[i];
      peaks[f] = Math.max(peaks[f], Math.abs(samples[i]));
    }
    energy[f + 1] = energy[f] + sum / size;
  }
  const around = new Float32Array(count);
  for (let f = 0; f < count; f++) {
    const from = Math.max(0, f - 16);
    const to = Math.min(count, f + 17);
    const own = [Math.max(0, f - 2), Math.min(count, f + 3)];
    const sum = energy[to] - energy[from] - (energy[own[1]] - energy[own[0]]);
    around[f] = Math.sqrt(Math.max(0, sum) / (to - from - (own[1] - own[0])));
  }
  return { size, peaks, around };
}

const FAINT = 0.008; // Too quiet to notice.

// How loud a moment may be. Next to speech there is no limit. In a pause, a sound may only be a little above the pause.
function allowed(around: number): number {
  if (around > 0.05) return Infinity;
  const times = around < 0.02 ? 4.5 : 4.5 + (around - 0.02) * 500;
  return Math.max(FAINT, around * times);
}

export function countTicks(samples: Float32Array, rate: number): number {
  const { peaks, around } = surroundings(samples, rate);
  return peaks.filter((peak, f) => peak > allowed(around[f]) * 1.5).length;
}

// Turns down lone ticks, such as lip sounds between words, to the level of the pause around them.
function soften(samples: Float32Array, rate: number) {
  const { size, peaks, around } = surroundings(samples, rate);
  const gains = peaks.map((peak, f) => Math.min(1, allowed(around[f]) / Math.max(peak, 1e-9)));
  const smooth = gains.map((_, f) => Math.min(gains[Math.max(0, f - 1)], gains[f], gains[Math.min(gains.length - 1, f + 1)]));
  for (let i = 0; i < samples.length; i++) {
    const at = i / size - 0.5;
    const f = Math.max(0, Math.floor(at));
    const next = Math.min(smooth.length - 1, f + 1);
    const part = Math.max(0, at - f);
    samples[i] *= smooth[f] * (1 - part) + smooth[next] * part;
  }
}

// Turns down the sharp top of the voice, above about 5.5 kHz, where "s" sounds and ticks are strongest.
function warm(samples: Float32Array, rate: number) {
  const A = Math.pow(10, -7 / 40);
  const w = (2 * Math.PI * 5500) / rate;
  const cos = Math.cos(w);
  const slope = Math.sqrt(A) * Math.sin(w) * Math.SQRT2;
  const a0 = A + 1 - (A - 1) * cos + slope;
  const b = [A * (A + 1 + (A - 1) * cos + slope), -2 * A * (A - 1 + (A + 1) * cos), A * (A + 1 + (A - 1) * cos - slope)].map((v) => v / a0);
  const a = [2 * (A - 1 - (A + 1) * cos), A + 1 - (A - 1) * cos - slope].map((v) => v / a0);
  let [x1, x2, y1, y2] = [0, 0, 0, 0];
  for (let i = 0; i < samples.length; i++) {
    const x = samples[i];
    const y = b[0] * x + b[1] * x1 + b[2] * x2 - a[0] * y1 - a[1] * y2;
    [x2, x1, y2, y1] = [x1, x, y1, y];
    samples[i] = y;
  }
}

export function clean(input: Float32Array, rate: number): { samples: Float32Array; checks: Checks } {
  const frames = loudness(input, rate);
  const size = Math.round(rate / 100);
  const quiet = 0.004;
  let first = 0;
  while (first < frames.length && frames[first] < quiet) first++;
  let last = frames.length - 1;
  while (last > first && frames[last] < quiet) last--;
  if (last <= first) throw new Error("the recording is silent");

  const speech = input.slice(Math.max(0, (first - 5) * size), Math.min(input.length, (last + 6) * size));

  const clipped = speech.reduce((count, s) => count + (Math.abs(s) > 0.999 ? 1 : 0), 0);
  for (const at of findClicks(speech, rate)) repair(speech, at);
  warm(speech, rate);

  // Some recordings start in the middle of a sound. Rise and fall softly, with quiet on both sides.
  const fade = Math.round(rate * 0.02);
  for (let i = 0; i < fade && i < speech.length; i++) {
    const gain = 0.5 - 0.5 * Math.cos((Math.PI * i) / fade);
    speech[i] *= gain;
    speech[speech.length - 1 - i] *= gain;
  }
  const rest = Math.round(rate * 0.3);
  const samples = new Float32Array(speech.length + 2 * rest);
  samples.set(speech, rest);

  let top = 0;
  for (const s of samples) top = Math.max(top, Math.abs(s));
  for (let i = 0; i < samples.length; i++) samples[i] *= PEAK / top;

  const ticksBefore = countTicks(samples, rate);
  // Turning one tick down also lowers what is around the next one, so a few rounds are needed.
  for (let round = 0; round < 6 && countTicks(samples, rate); round++) soften(samples, rate);

  const after = loudness(samples, rate);
  let run = 0;
  let longest = 0;
  for (const level of after) {
    run = level < quiet ? run + 1 : 0;
    longest = Math.max(longest, run);
  }
  return {
    samples,
    checks: { peak: PEAK, clipped, clicks: findClicks(samples, rate).length, ticks: countTicks(samples, rate), ticksBefore, longestPause: longest / 100 },
  };
}

// The second in which each line starts. Guesses by the length of the text, and then moves to the nearest pause.
export function findCues(samples: Float32Array, rate: number, lines: string[]): number[] {
  const frames = loudness(samples, rate);
  const pauses: { middle: number; length: number }[] = [];
  let from = -1;
  for (let f = 0; f <= frames.length; f++) {
    const isQuiet = f < frames.length && frames[f] < 0.008;
    if (isQuiet && from < 0) from = f;
    if (!isQuiet && from >= 0) {
      if (f - from >= 18) pauses.push({ middle: (from + f) / 200, length: (f - from) / 100 });
      from = -1;
    }
  }
  const total = samples.length / rate;
  const weights = lines.map((line) => line.replace(/[\u0591-\u05c7]/g, "").length + 6);
  const all = weights.reduce((a, b) => a + b, 0);
  const cues = [0];
  let passed = 0;
  for (let i = 0; i < lines.length - 1; i++) {
    passed += weights[i];
    const guess = (passed / all) * total;
    const reach = Math.max(1.5, total * 0.06);
    const near = pauses.filter((p) => p.middle > cues[i] + 0.4 && Math.abs(p.middle - guess) < reach);
    // Between sentences the pause is longer than inside one, so a long pause wins over a close one.
    near.sort((a, b) => Math.abs(a.middle - guess) - a.length * 2.5 - (Math.abs(b.middle - guess) - b.length * 2.5));
    cues.push(Math.round((near[0]?.middle ?? Math.max(guess, cues[i] + 0.4)) * 100) / 100);
  }
  return cues;
}
