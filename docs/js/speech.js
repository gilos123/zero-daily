// Plays the recorded stories, and listens to spoken questions.
//
// Every start, stop and jump is a short fade, and a whole recording is loaded before it plays,
// so that the sound never begins, ends or breaks with a click.
import { SUPABASE_URL } from './config.js';

const FADE = 0.12; // seconds
const listeners = new Set();
const loaded = new Map(); // path -> the decoded sound

const state = { id: null, title: '', tracks: [], index: 0, part: 0, playing: false, loading: false, problem: '' };
let context = null;
let sound = null; // What is playing now: { source, leave, track, first, startedAt, offset }
let turn = 0; // Goes up on every start and stop, so that an old load or an old ending cannot move the player on.
let clock = null;

function emit() {
  for (const listener of listeners) listener({ ...state });
}

async function load(path) {
  if (!loaded.has(path)) {
    const res = await fetch(`${SUPABASE_URL}/storage/v1/object/public/audio/${encodeURIComponent(path)}`);
    if (!res.ok) throw new Error(`Loading the recording failed: ${res.status}`);
    loaded.set(path, await context.decodeAudioData(await res.arrayBuffer()));
  }
  return loaded.get(path);
}

function fadeOut() {
  turn += 1;
  clearInterval(clock);
  if (!sound) return;
  const { source, leave } = sound;
  const now = context.currentTime;
  leave.gain.setTargetAtTime(0, now, FADE / 4);
  source.stop(now + FADE * 2);
  sound = null;
}

// The recording that holds a line, when several are played one after the other.
function locate(index) {
  let first = 0;
  for (const [number, track] of state.tracks.entries()) {
    if (index < first + track.lines.length) return { number, track, first };
    first += track.lines.length;
  }
  return null;
}

function follow() {
  const { track, first, startedAt, offset } = sound;
  const second = offset + context.currentTime - startedAt;
  let line = 0;
  while (line + 1 < track.cues.length && track.cues[line + 1] <= second) line += 1;
  const total = state.tracks.reduce((sum, t) => sum + t.seconds, 0);
  const before = state.tracks.slice(0, state.tracks.indexOf(track)).reduce((sum, t) => sum + t.seconds, 0);
  state.index = first + line;
  state.part = Math.min(1, (before + second) / total);
  emit();
}

async function playFrom(index) {
  fadeOut();
  const mine = turn;
  const { number, track, first } = locate(index);
  Object.assign(state, { index, playing: true, loading: true, problem: '' });
  emit();
  try {
    context ??= new AudioContext({ latencyHint: 'playback' });
    const ready = context.resume(); // Has to be called while the click is handled.
    const buffer = await load(track.path);
    await ready;
    if (mine !== turn) return;

    const source = context.createBufferSource();
    const enter = context.createGain();
    const leave = context.createGain(); // Apart from the first, so that a quick stop does not cut a fade in the middle.
    source.buffer = buffer;
    source.connect(enter).connect(leave).connect(context.destination);
    const startedAt = context.currentTime + 0.05;
    const offset = track.cues[index - first] ?? 0;
    enter.gain.value = 0;
    enter.gain.setValueAtTime(0, startedAt);
    enter.gain.linearRampToValueAtTime(1, startedAt + FADE);
    source.start(startedAt, offset);
    source.onended = () => {
      if (mine !== turn) return;
      clearInterval(clock);
      sound = null;
      if (number + 1 < state.tracks.length) {
        playFrom(first + track.lines.length);
      } else {
        Object.assign(state, { index: 0, part: 0, playing: false });
        emit();
      }
    };
    sound = { source, leave, track, first, startedAt, offset };
    state.loading = false;
    clock = setInterval(follow, 200);
    emit();
  } catch (error) {
    if (mine !== turn) return;
    console.error(error);
    Object.assign(state, { playing: false, loading: false, problem: 'ההקלטה לא נטענה. אפשר ללחוץ שוב על נגן.' });
    emit();
  }
}

export const player = {
  subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  snapshot: () => ({ ...state }),
  // Plays the recordings, or pauses them if they are the ones playing now.
  toggle(id, title, tracks) {
    if (state.id !== id) Object.assign(state, { id, title, tracks, index: 0, part: 0 });
    else if (state.playing) return this.pause();
    return playFrom(state.index);
  },
  pause() {
    fadeOut();
    Object.assign(state, { playing: false, loading: false });
    emit();
  },
  // Moves by a number of lines, and starts from the beginning if something else was loaded.
  move(id, title, tracks, step) {
    const same = state.id === id;
    const wasPlaying = same && state.playing;
    const from = same ? state.index : 0;
    const last = tracks.reduce((sum, track) => sum + track.lines.length, 0) - 1;
    Object.assign(state, { id, title, tracks, index: Math.min(last, Math.max(0, from + step)), problem: '' });
    if (wasPlaying) playFrom(state.index);
    else emit();
  },
};

const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
export const canListen = Boolean(Recognition);

// Listens to one question. Returns a function that stops listening.
export function listen({ onText, onEnd }) {
  const recognition = new Recognition();
  recognition.lang = 'he-IL';
  recognition.interimResults = false;
  let problem = '';
  recognition.onresult = (event) => onText(event.results[0][0].transcript);
  recognition.onerror = (event) => {
    if (event.error === 'not-allowed') problem = 'הדפדפן לא קיבל אישור להשתמש במיקרופון.';
    else if (event.error === 'no-speech') problem = 'לא שמעתי כלום. אפשר לנסות שוב.';
    else if (event.error !== 'aborted') problem = 'ההקלטה לא הצליחה. אפשר לכתוב את השאלה.';
  };
  recognition.onend = () => onEnd(problem);
  recognition.start();
  return () => recognition.stop();
}
