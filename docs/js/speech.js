// Reads lines aloud with the device's own Hebrew voice.
const synth = window.speechSynthesis;
const RATES = [1, 1.25, 0.8];
const listeners = new Set();

const state = { id: null, title: '', lines: [], index: 0, playing: false, rate: 1, problem: '' };
let turn = 0; // Goes up on every start and stop, so that a cancelled line cannot move the player on.

const hebrewVoice = () => synth?.getVoices().find((v) => /^(he|iw)\b/i.test(v.lang)) || null;

// Chrome fills the voice list a moment after the page opens.
function voiceReady() {
  if (!synth || synth.getVoices().length) return Promise.resolve(hebrewVoice());
  return new Promise((resolve) => {
    const finish = () => resolve(hebrewVoice());
    synth.addEventListener('voiceschanged', finish, { once: true });
    setTimeout(finish, 1500);
  });
}

function emit() {
  for (const listener of listeners) listener({ ...state });
}

function stopVoice() {
  turn += 1;
  synth?.cancel();
}

// The device voice clicked between sentences and misread Hebrew. Nothing is spoken until recorded audio replaces it.
const DEVICE_VOICE = false;

async function speakLine() {
  stopVoice();
  if (!DEVICE_VOICE) {
    state.playing = false;
    state.problem = 'הקול כבוי עכשיו. קול חדש בהכנה. בינתיים אפשר לקרוא כאן.';
    emit();
    return;
  }
  const mine = turn;
  state.playing = true;
  state.problem = '';
  emit();

  const voice = await voiceReady();
  if (mine !== turn) return;
  if (!voice) {
    state.playing = false;
    state.problem = 'אין בדפדפן הזה קול בעברית. אפשר לנסות ב-Chrome או ב-Safari, או לקרוא את הטקסט כאן.';
    emit();
    return;
  }

  const line = new SpeechSynthesisUtterance(state.lines[state.index]);
  line.voice = voice;
  line.lang = voice.lang;
  line.rate = state.rate;
  line.onend = () => {
    if (mine !== turn) return;
    if (state.index + 1 < state.lines.length) {
      state.index += 1;
      speakLine();
    } else {
      state.playing = false;
      state.index = 0;
      emit();
    }
  };
  line.onerror = () => {
    if (mine !== turn) return;
    state.playing = false;
    state.problem = 'ההקראה נעצרה. אפשר ללחוץ שוב על נגן.';
    emit();
  };
  synth.speak(line);
}

export const player = {
  subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  snapshot: () => ({ ...state }),
  // Plays the lines, or pauses them if they are the ones playing now.
  toggle(id, title, lines) {
    if (state.id !== id) Object.assign(state, { id, title, lines, index: 0 });
    else if (state.playing) return this.pause();
    return speakLine();
  },
  pause() {
    stopVoice();
    state.playing = false;
    emit();
  },
  // Moves by a number of lines, and starts from the beginning if other lines were loaded.
  move(id, title, lines, step) {
    const same = state.id === id;
    const wasPlaying = same && state.playing;
    const from = same ? state.index : 0;
    Object.assign(state, { id, title, lines, index: Math.min(lines.length - 1, Math.max(0, from + step)) });
    if (wasPlaying) speakLine();
    else {
      stopVoice();
      state.playing = false;
      emit();
    }
  },
  nextRate() {
    state.rate = RATES[(RATES.indexOf(state.rate) + 1) % RATES.length];
    if (state.playing) speakLine();
    else emit();
  },
  say(id, text) {
    Object.assign(state, { id, title: '', lines: [text], index: 0 });
    speakLine();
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
