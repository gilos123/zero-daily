import { drawScene, escapeHtml, icon, nightCity, owl } from './art.js';
import { chatHtml, startChat } from './chat.js';
import { loadItems, loadLastRun } from './data.js';
import { player } from './speech.js';

const main = document.querySelector('#main');
const KINDS = {
  podcast: { tab: 'האזנה', action: 'להאזין' },
  story: { tab: 'סיפור', action: 'לסיפור' },
  comic: { tab: 'קומיקס', action: 'לקומיקס' },
};
const TEXT_SIZES = [['regular', 'רגיל'], ['large', 'גדול'], ['huge', 'גדול מאוד']];

let items = null;
let textSize = 'large';
const playable = new Map(); // id -> { title, tracks }, for the buttons on the page now.

const plural = (count, one, two, many) => (count === 1 ? one : count === 2 ? two : `${count} ${many}`);
const minutesText = (seconds) => plural(Math.max(1, Math.round(seconds / 60)), 'דקה', 'שתי דקות', 'דקות');
const kindsOf = (item) => Object.keys(KINDS).filter((kind) => item.contents[kind]);
const link = (item, kind) => `#/item/${encodeURIComponent(item.slug)}/${kind}`;
const urgentBadge = (item) => (item.severity === 'urgent' ? `<span class="badge urgent">${icon('urgent', 22)}דחוף</span>` : '');
const sampleNote = '<p class="small">הסיפורים כאן בדויים. הם דוגמאות, עד שהסוכן יתחיל לעבוד.</p>';
const oneSampleNote = '<p class="small">הסיפור הזה בדוי. הוא נכתב לדוגמה, לפני שהסוכן התחיל לעבוד.</p>';

const waitingNote = '<p class="problem">ההקלטה עוד לא מוכנה. בינתיים אפשר לקרוא.</p>';

function register(id, title, tracks) {
  playable.set(id, { title, tracks });
  return escapeHtml(id);
}

function readableLines(item, kind) {
  const { body } = item.contents[kind];
  if (kind === 'podcast') return body.lines;
  if (kind === 'story') return body.paragraphs;
  return body.panels.flatMap((panel) => [panel.caption, panel.speech].filter(Boolean));
}

// What the player needs in order to play one content, or null if it was not recorded yet.
function trackOf(item, kind) {
  const recording = item.contents[kind]?.recording;
  return recording ? { ...recording, seconds: Number(recording.seconds), lines: readableLines(item, kind) } : null;
}

function playButton(id, text) {
  return `<button type="button" class="button blue" data-play="${id}"><span class="when-paused">${icon('play', 24)}${text}</span><span class="when-playing">${icon('pause', 24)}להשהות</span></button>`;
}

const roundPlay = (id, name) =>
  `<button type="button" class="play" data-play="${id}" data-name="${escapeHtml(name)}" aria-label="לנגן: ${escapeHtml(name)}"><span class="when-paused">${icon('play', 42)}</span><span class="when-playing">${icon('pause', 42)}</span></button>`;

// ---- Screens ----

function greeting() {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 12) return 'בוקר טוב';
  if (hour >= 12 && hour < 18) return 'צהריים טובים';
  return 'ערב טוב';
}

function formatLinks(item, first) {
  return kindsOf(item)
    .map((kind) => `<a class="button ${kind === first ? 'blue' : 'white'}" href="${link(item, kind)}">${icon(kind)}${KINDS[kind].action}</a>`)
    .join('');
}

function card(item, featured) {
  const kinds = kindsOf(item);
  return `<article class="card ${featured ? 'featured' : ''}">
    <div class="card-picture">${drawScene(item.cover, item.cover?.alt)}</div>
    <div class="card-text">${urgentBadge(item)}<h3>${escapeHtml(item.title)}</h3><p>${escapeHtml(item.summary)}</p>
    <div class="buttons">${formatLinks(item, kinds[0])}</div></div>
  </article>`;
}

function homeScreen() {
  if (!items.length) {
    return { title: 'היום', html: `<section class="hero"><div class="hero-text"><h1>עוד אין סיפורים</h1><p>הינשוף יביא סיפורים חדשים אחרי הסריקה הבאה.</p></div><div class="hero-picture">${nightCity()}</div></section>` };
  }
  const real = items.filter((item) => !item.is_sample);
  const shown = real.length ? real : items; // The samples leave this screen when the first real story arrives.
  const today = shown.filter((item) => item.published_on === shown[0].published_on);
  const earlier = shown.filter((item) => item.published_on !== shown[0].published_on);
  const isToday = shown[0].published_on === new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
  const tracks = today.map((item) => trackOf(item, 'podcast')).filter(Boolean);
  const length = minutesText(tracks.reduce((sum, track) => sum + track.seconds, 0));
  const waiting = plural(today.length, 'סיפור אחד מחכה', 'שני סיפורים מחכים', 'סיפורים מחכים');
  const id = tracks.length && register('today', 'פודקאסט היום', tracks);

  return {
    title: 'היום',
    html: `<section class="hero"><div class="hero-text">
        <h1>${greeting()}. ${today.length === 3 ? 'שלושה סיפורים מחכים' : waiting} לך.</h1>
        <p>הינשוף קרא הכול בלילה, ובחר רק את מה שחשוב.</p>
        ${tracks.length ? `<div class="mini-player" data-player="${id}">${roundPlay(id, 'פודקאסט היום')}<div class="mini-player-text"><strong>פודקאסט היום</strong><span data-line data-idle="${length}">${length}</span><progress data-progress max="1" value="0" aria-label="כמה כבר הושמע"></progress></div></div><p class="problem" data-problem role="status"></p>` : waitingNote}
      </div><div class="hero-picture">${nightCity()}</div></section>
      <section class="stack"><h2>${isToday || !real.length ? 'הסיפורים של היום' : 'הסיפורים האחרונים'}</h2>${card(today[0], true)}<div class="cards">${today.slice(1).map((item) => card(item, false)).join('')}</div></section>
      ${earlier.length ? `<section class="stack"><h2>מהימים הקודמים</h2><div class="cards">${earlier.map((item) => card(item, false)).join('')}</div></section>` : ''}
      ${real.length ? '' : sampleNote}`,
  };
}

const WAVE = [18, 34, 52, 28, 62, 40, 22, 48, 70, 36, 20, 44, 58, 30, 24, 66, 42, 28, 54, 34, 18, 46, 60, 38, 26, 50, 72, 40, 30, 56, 36, 22, 48, 64, 34, 20, 42, 58, 28, 16];

function podcastView(item) {
  const { lines } = item.contents.podcast.body;
  const track = trackOf(item, 'podcast');
  const id = track && register(`${item.slug}/podcast`, item.title, [track]);
  const bars = WAVE.map((h, i) => `<rect x="${i * 15}" y="${40 - h / 2}" width="8" height="${h}" rx="4"/>`).join('');
  return `<section class="player" ${track ? `data-player="${id}"` : ''} aria-label="נגן">
      <div class="player-picture">${drawScene(item.cover, item.cover?.alt)}</div>
      <div class="player-lines"><p data-line>${escapeHtml(lines[0])}</p><p class="next" data-next>${escapeHtml(lines[1] || '')}</p></div>
      ${track ? `<svg class="wave" viewBox="0 0 593 80" preserveAspectRatio="none" aria-hidden="true">${bars}</svg>
      <p class="player-count" data-count>משפט 1 מתוך ${lines.length}</p>
      <div class="player-buttons"><button type="button" class="ghost" data-move="-1">הקודם</button>${roundPlay(id, item.title)}<button type="button" class="ghost" data-move="1">הבא</button></div>
      <p class="problem" data-problem role="status"></p>` : waitingNote}
    </section>
    <details class="transcript"><summary>כל הטקסט</summary>${lines.map((line) => `<p>${escapeHtml(line)}</p>`).join('')}</details>`;
}

function storyView(item) {
  const { paragraphs } = item.contents.story.body;
  const track = trackOf(item, 'story');
  const id = track && register(`${item.slug}/story`, item.title, [track]);
  const sizes = TEXT_SIZES.map(([size, label]) => `<button type="button" class="size ${size}" data-size="${size}" aria-label="${label}" aria-pressed="${size === textSize}">א</button>`).join('');
  return `<article class="story" ${track ? `data-player="${id}"` : ''}>
      <div class="story-picture">${drawScene(item.cover, item.cover?.alt)}</div>
      <div class="story-text"><div class="story-tools">${track ? playButton(id, 'להקריא לי') : ''}<div class="sizes" role="group" aria-label="גודל הטקסט">${sizes}</div></div>
      <p class="problem" data-problem role="status"></p>
      <div class="paragraphs ${textSize}">${paragraphs.map((p, i) => `<p data-spoken="${i}">${escapeHtml(p)}</p>`).join('')}</div></div>
    </article>`;
}

// A picture from docs/img/comics, or a drawing until there is one.
function panelArt({ image, alt, scene }) {
  if (!/^[a-z0-9-]+\.webp$/.test(image ?? '')) return drawScene(scene, alt);
  return `<img class="picture" src="img/comics/${image}" alt="${escapeHtml(alt)}" width="800" height="800">`;
}

function comicView(item) {
  const { panels } = item.contents.comic.body;
  const track = trackOf(item, 'comic');
  const id = track && register(`${item.slug}/comic`, item.title, [track]);
  let spoken = 0;
  const cells = panels.map((panel) => {
    const caption = panel.caption ? `<p class="caption" data-spoken="${spoken++}">${escapeHtml(panel.caption)}</p>` : '';
    const speech = panel.speech ? `<p class="speech" data-spoken="${spoken++}">״${escapeHtml(panel.speech)}״</p>` : '';
    return `<li>${caption}${panelArt(panel)}${speech}</li>`;
  });
  return `<div class="stack" ${track ? `data-player="${id}"` : ''}>${track ? `<div>${playButton(id, 'להקריא לי')}</div>` : ''}<p class="problem" data-problem role="status"></p>
    <ol class="comic" aria-label="קומיקס, ${panels.length} תמונות">${cells.join('')}</ol></div>`;
}

const VIEWS = { podcast: podcastView, story: storyView, comic: comicView };

function itemScreen(slug, wanted) {
  const item = items.find((candidate) => candidate.slug === slug);
  if (!item) return missingScreen();
  const kinds = kindsOf(item);
  const kind = kinds.includes(wanted) ? wanted : kinds[0];
  const tabs = kinds
    .map((k) => `<a href="${link(item, k)}" ${k === kind ? 'aria-current="page"' : ''}>${icon(k, 28)}${KINDS[k].tab}</a>`)
    .join('');
  return {
    title: item.title,
    html: `<div class="item-title"><h1>${escapeHtml(item.title)}</h1>${urgentBadge(item)}</div>
      <div class="item"><div class="item-content">
        <nav class="tabs" aria-label="איך לקבל את הסיפור">${tabs}</nav>
        ${kind ? VIEWS[kind](item) : '<p>הסיפור הזה עוד לא מוכן.</p>'}
        ${item.takeaway ? `<p class="takeaway"><strong>מה לקחת מזה:</strong> ${escapeHtml(item.takeaway)}</p>` : ''}
        ${item.source_url ? `<p><a href="${escapeHtml(item.source_url)}" rel="noopener noreferrer" target="_blank">לכתבה המקורית${item.source_name ? ` באתר ${escapeHtml(item.source_name)}` : ''} (נפתחת בלשונית חדשה)</a></p>` : ''}
        ${item.is_sample ? oneSampleNote : ''}
      </div>${chatHtml(item.slug)}</div>`,
  };
}

const chatScreen = () => ({ title: 'לשאול את הינשוף', html: `<div class="chat-screen">${chatHtml('', 'h1')}</div>` });

const missingScreen = () => ({
  title: 'לא נמצא',
  html: '<section class="stack"><h1>הדף הזה לא נמצא</h1><p>אולי הקישור ישן.</p><p><a class="button blue" href="#/">לסיפורים של היום</a></p></section>',
});

const ACTIONS = { email_draft: { icon: 'mail', text: 'טיוטת מייל' }, calendar_event: { icon: 'calendar', text: 'אירוע ביומן' } };

function decisionText(row) {
  if (row.decision === 'skip') return 'דילגתי';
  const skills = row.skills.filter((skill) => KINDS[skill]).map((skill) => ({ podcast: 'פודקאסט', story: 'סיפור', comic: 'קומיקס' })[skill]);
  return [...skills, ACTIONS[row.action?.type]?.text].filter(Boolean).join(', ');
}

function draftCard(row) {
  const { to, subject, body } = row.action;
  const where = row.is_sample
    ? '<p class="small">זו דוגמה. כשהסוכן יחובר, הטיוטה תחכה ב-Gmail של חשבון הבדיקה.</p>'
    : '<p><a class="button blue" href="https://mail.google.com/mail/#drafts" rel="noopener noreferrer" target="_blank">לפתוח את הטיוטה ב-Gmail</a></p>';
  return `<section class="draft"><h2>טיוטת מייל מחכה לאישור שלך</h2><p>${escapeHtml(row.reason.replace(/\.$/, ''))}. לכן הכנתי טיוטה, ולא שלחתי.</p>
    <div class="letter"><p><strong>אל:</strong> ${escapeHtml(to)}</p><p><strong>נושא:</strong> ${escapeHtml(subject)}</p><p class="letter-body">${escapeHtml(body)}</p></div>${where}</section>`;
}

async function agentScreen() {
  const run = await loadLastRun();
  if (!run.length) {
    return { title: 'מה עשה הינשוף', html: '<section class="stack"><h1>הינשוף עוד לא יצא לדרך</h1><p>אחרי הסריקה הראשונה יופיעו כאן כל ההחלטות שלו.</p></section>' };
  }
  const done = run.filter((row) => row.decision !== 'skip');
  const actions = run.filter((row) => row.action);
  const order = [...done.filter((r) => r.action), ...done.filter((r) => !r.action), ...run.filter((r) => r.decision === 'skip')];
  const count = (number, text) => `<div><dt>${text}</dt><dd>${number}</dd></div>`;
  const rows = order.map((row) => {
    const symbol = row.action ? ACTIONS[row.action.type]?.icon : row.decision === 'skip' ? 'skip' : row.skills[0];
    return `<li><span class="decision-icon ${row.action ? 'acted' : row.decision === 'skip' ? 'skipped' : ''}">${icon(symbol, 28)}</span>
      <div class="decision-text"><h3>${escapeHtml(row.article_title)}</h3><p>${escapeHtml(row.reason)}</p></div><strong>${decisionText(row)}</strong></li>`;
  });
  const when = new Date(run[0].run_at).toLocaleString('he-IL', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  return {
    title: 'מה עשה הינשוף',
    html: `<section class="run"><div class="run-text"><h1>קראתי ${plural(run.length, 'כתבה אחת', 'שתי כתבות', 'כתבות')}</h1>
        <p>${run[0].is_sample ? 'ריצה לדוגמה, לא אמיתית' : `הריצה האחרונה: ${when}`}</p>
        <dl>${count(run.length - done.length, 'דילגתי')}${count(done.length, 'הפכתי לסיפורים')}${count(actions.length, 'מחכים לאישור')}</dl></div>${owl('run-owl', true)}</section>
      ${run.filter((row) => row.action?.type === 'email_draft').map(draftCard).join('')}
      <section class="stack"><h2>איך החלטתי</h2><ul class="decisions">${rows.join('')}</ul></section>`,
  };
}

// ---- Player state on the page ----

function showPlayer(state) {
  for (const button of main.querySelectorAll('[data-play]')) {
    const on = state.playing && state.id === button.dataset.play;
    button.classList.toggle('playing', on);
    if (button.dataset.name) button.setAttribute('aria-label', `${on ? 'להשהות' : 'לנגן'}: ${button.dataset.name}`);
  }
  for (const box of main.querySelectorAll('[data-player]')) {
    const mine = state.id === box.dataset.player;
    const lines = playable.get(box.dataset.player).tracks.flatMap((track) => track.lines);
    const index = mine ? state.index : 0;
    const line = box.querySelector('[data-line]');
    if (line) line.textContent = mine && state.loading ? 'טוען את ההקלטה…' : line.dataset.idle && !(mine && (state.playing || index)) ? line.dataset.idle : lines[index];
    const next = box.querySelector('[data-next]');
    if (next) next.textContent = lines[index + 1] || '';
    const counter = box.querySelector('[data-count]');
    if (counter) counter.textContent = `משפט ${index + 1} מתוך ${lines.length}`;
    const progress = box.querySelector('[data-progress]');
    if (progress) progress.value = mine ? state.part : 0;
    const bars = box.querySelectorAll('.wave rect');
    bars.forEach((bar, i) => bar.classList.toggle('played', mine && i / bars.length < (index + 1) / lines.length && (state.playing || index > 0)));
    box.querySelectorAll('[data-spoken]').forEach((el) => el.classList.toggle('spoken-now', mine && state.playing && Number(el.dataset.spoken) === index));
  }
  for (const problem of main.querySelectorAll('[data-problem]')) problem.textContent = state.problem;
}

main.addEventListener('click', (event) => {
  const play = event.target.closest('[data-play]');
  const move = event.target.closest('[data-move]');
  const size = event.target.closest('[data-size]');
  if (play) {
    const { title, tracks } = playable.get(play.dataset.play);
    player.toggle(play.dataset.play, title, tracks);
  } else if (move) {
    const { player: id } = move.closest('[data-player]').dataset;
    const { title, tracks } = playable.get(id);
    player.move(id, title, tracks, Number(move.dataset.move));
  } else if (size) {
    textSize = size.dataset.size;
    main.querySelector('.paragraphs').className = `paragraphs ${textSize}`;
    for (const button of main.querySelectorAll('[data-size]')) button.setAttribute('aria-pressed', String(button === size));
  } else if (event.target.closest('[data-retry]')) {
    showScreen();
  }
});

// ---- Moving between screens ----

function screenFor([name, slug, kind]) {
  if (!name) return ['home', homeScreen];
  if (name === 'item' && slug) return ['item', () => itemScreen(slug, kind)];
  if (name === 'chat') return ['chat', chatScreen];
  if (name === 'agent') return ['agent', agentScreen];
  return ['missing', missingScreen];
}

let visit = 0;
let firstVisit = true;

async function showScreen() {
  const mine = ++visit;
  const parts = location.hash.replace(/^#\/?/, '').split('/').map((part) => {
    try {
      return decodeURIComponent(part);
    } catch {
      return '';
    }
  });
  const [name, build] = screenFor(parts);
  let screen;
  try {
    items ??= await loadItems();
    screen = await build();
  } catch (error) {
    console.error(error);
    screen = {
      title: 'תקלה',
      html: '<section class="stack"><h1>הסיפורים לא נטענו</h1><p>אולי החיבור לאינטרנט נפל. אפשר לנסות שוב.</p><p><button type="button" class="button blue" data-retry>לנסות שוב</button></p></section>',
    };
  }
  if (mine !== visit) return;

  player.pause();
  main.innerHTML = screen.html;
  document.title = `${screen.title} | ZeroDaily`;
  for (const a of document.querySelectorAll('[data-nav]')) {
    if (a.dataset.nav === name) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  startChat(main);
  showPlayer(player.snapshot());
  // Without a page load, a screen reader needs the focus moved to hear that the screen changed.
  if (!firstVisit) {
    window.scrollTo(0, 0);
    main.focus({ preventScroll: true });
  }
  firstVisit = false;
}

const NAV_ICONS = { home: 'home', chat: 'mic', agent: 'done' }; // Shown on phones, where the menu is at the bottom.
for (const a of document.querySelectorAll('[data-nav]')) a.insertAdjacentHTML('afterbegin', icon(NAV_ICONS[a.dataset.nav], 28));

document.querySelector('.skip-link').addEventListener('click', (event) => {
  event.preventDefault(); // The address after # chooses the screen, so the link must not change it.
  main.focus();
});
player.subscribe(showPlayer);
window.addEventListener('hashchange', showScreen);
window.addEventListener('pagehide', () => player.pause());
showScreen();
