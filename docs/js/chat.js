import { escapeHtml, icon, owl } from './art.js';
import { askOwl } from './data.js';
import { canListen, listen, player } from './speech.js';

const GENERAL = '';
const SUGGESTIONS = {
  item: ['להסביר לי בדוגמה מהחיים', 'איך בודקים את זה בבדיקת חדירה?', 'איך מתגוננים מזה?'],
  general: ['מה הסיפור הכי חשוב היום?', 'מה זאת חולשת יום אפס?', 'איך עובדת בדיקת חדירה?'],
};
const VOICE_SETTING = 'zerodaily-read-answers';

const talks = new Map(); // One conversation for each story, kept until the page closes.
let stopListening = null;

function talkFor(slug) {
  if (!talks.has(slug)) talks.set(slug, { messages: [], used: new Set(), waiting: false });
  return talks.get(slug);
}

function readsAnswers() {
  try {
    return localStorage.getItem(VOICE_SETTING) !== 'no';
  } catch {
    return true;
  }
}

function saveReadsAnswers(on) {
  try {
    localStorage.setItem(VOICE_SETTING, on ? 'yes' : 'no');
  } catch {
    // The setting lasts until the page closes when the browser blocks storage.
  }
}

export function chatHtml(slug, headingTag = 'h2') {
  const greeting = slug ? 'היי, אני הינשוף. מה לא היה ברור?' : 'היי, אני הינשוף. על מה נדבר?';
  return `<section class="chat" data-chat="${escapeHtml(slug || GENERAL)}" aria-label="שיחה עם הינשוף">
    <div class="chat-title">${owl('chat-owl')}<${headingTag}>לשאול את הינשוף</${headingTag}></div>
    <div class="messages" role="log" aria-label="הודעות" tabindex="0"><p class="message from-owl">${greeting}</p></div>
    <div class="suggestions"></div>
    ${canListen ? `<button type="button" class="button yellow mic" data-mic>${icon('mic', 30)}<span>לשאול בקול</span></button>` : ''}
    <form class="ask">
      <label for="question">${canListen ? 'או לכתוב שאלה' : 'לכתוב שאלה'}</label>
      <div class="ask-row"><input id="question" type="text" maxlength="500" autocomplete="off" required>
      <button type="submit" class="round" aria-label="לשלוח">${icon('send')}</button></div>
    </form>
    <label class="check"><input type="checkbox" data-read-answers ${readsAnswers() ? 'checked' : ''}>להקריא לי את התשובות</label>
    <p class="small">התשובות נכתבות בבינה מלאכותית, והיא יכולה לטעות. לא לכתוב כאן פרטים אישיים.</p>
  </section>`;
}

export function startChat(root) {
  const box = root.querySelector('[data-chat]');
  if (!box) return;
  stopListening?.();
  stopListening = null;

  const slug = box.dataset.chat;
  const talk = talkFor(slug);
  const log = box.querySelector('.messages');
  const suggestions = box.querySelector('.suggestions');
  const input = box.querySelector('#question');
  const mic = box.querySelector('[data-mic]');

  const addMessage = ({ role, text }) => {
    const p = document.createElement('p');
    p.className = `message ${role === 'user' ? 'from-user' : 'from-owl'}`;
    p.textContent = text;
    log.append(p);
    log.scrollTop = log.scrollHeight;
    return p;
  };

  const drawSuggestions = () => {
    const open = SUGGESTIONS[slug ? 'item' : 'general'].filter((s) => !talk.used.has(s));
    suggestions.replaceChildren(
      ...open.map((text) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = text;
        button.addEventListener('click', () => ask(text));
        return button;
      }),
    );
  };

  async function ask(text) {
    if (talk.waiting) return;
    const hadFocus = suggestions.contains(document.activeElement);
    const history = talk.messages.filter((m) => !m.failed).map(({ role, text: t }) => ({ role, text: t }));
    const question = { role: 'user', text };
    talk.messages.push(question);
    talk.used.add(text);
    talk.waiting = true;
    addMessage(question);
    drawSuggestions();
    if (hadFocus) input.focus();
    const thinking = addMessage({ role: 'model', text: 'הינשוף חושב…' });
    thinking.classList.add('thinking');

    const result = await askOwl(text, history, slug || undefined);
    talk.waiting = false;
    question.failed = !result.ok;
    const reply = { role: 'model', text: result.text, failed: !result.ok };
    talk.messages.push(reply);
    thinking.remove();
    // The person may have moved between the tabs of the story meanwhile, which draws a new box.
    if (talk.show?.(reply) && result.ok && readsAnswers()) player.say(`answer-${talk.messages.length}`, result.text);
  }

  talk.show = (message) => {
    if (!box.isConnected) return false;
    addMessage(message);
    return true;
  };

  talk.messages.forEach(addMessage);
  drawSuggestions();

  box.querySelector('.ask').addEventListener('submit', (event) => {
    event.preventDefault();
    const text = input.value.trim();
    if (!text || talk.waiting) return;
    input.value = '';
    ask(text);
  });

  box.querySelector('[data-read-answers]').addEventListener('change', (event) => {
    saveReadsAnswers(event.target.checked);
    if (!event.target.checked && player.snapshot().id?.startsWith('answer-')) player.pause();
  });

  mic?.addEventListener('click', () => {
    if (stopListening) {
      stopListening();
      return;
    }
    player.pause();
    const label = mic.querySelector('span');
    mic.setAttribute('aria-pressed', 'true');
    label.textContent = 'מקשיב, אפשר לדבר';
    stopListening = listen({
      onText: ask,
      onEnd: (problem) => {
        stopListening = null;
        mic.setAttribute('aria-pressed', 'false');
        label.textContent = 'לשאול בקול';
        if (problem && box.isConnected) addMessage({ role: 'model', text: problem });
      },
    });
  });
}
