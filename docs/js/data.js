import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

const SEVERITY_ORDER = { urgent: 0, interesting: 1, study: 2 };

async function read(path) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { headers: { apikey: SUPABASE_KEY } });
  if (!res.ok) throw new Error(`Reading ${path.split('?')[0]} failed: ${res.status}`);
  return res.json();
}

// Newest day first, and the urgent stories first within a day.
export async function loadItems() {
  const items = await read(
    'items?select=slug,title,summary,takeaway,severity,source_name,source_url,cover,published_on,is_sample,contents(kind,body,recordings(path,seconds,cues))&order=published_on.desc&limit=30',
  );
  return items
    .map((item) => ({ ...item, contents: Object.fromEntries(item.contents.map(({ recordings, ...c }) => [c.kind, { ...c, recording: recordings }])) }))
    .sort((a, b) => b.published_on.localeCompare(a.published_on) || SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
}

export async function loadLastRun() {
  const rows = await read(
    'agent_log?select=run_id,run_at,article_title,article_url,decision,reason,skills,action,is_sample&order=run_at.desc&limit=100',
  );
  return rows.filter((row) => row.run_id === rows[0].run_id);
}

const CHAT_ERRORS = {
  not_connected: 'עוד לא חיברו אותי למודל השפה. בינתיים אפשר להאזין לסיפור.',
  limit: 'ענינו היום על הרבה שאלות, והגענו למכסה. אפשר לחזור מחר.',
  question: 'השאלה ארוכה מדי. אפשר לקצר ולנסות שוב?',
};

export async function askOwl(question, history, item) {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/chat`, {
    method: 'POST',
    headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ question, history, item }),
  }).catch(() => null);
  const body = await res?.json().catch(() => null);
  if (res?.ok && body?.answer) return { ok: true, text: body.answer };
  return { ok: false, text: CHAT_ERRORS[body?.error] || 'לא הצלחתי לענות עכשיו. אפשר לנסות שוב בעוד דקה.' };
}
