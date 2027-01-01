// Works out what you meant by what you typed. The first answer is what Enter does,
// and the screen always shows it before you press it.
import { add, toBS, fromBS } from './dates.js';

const EN = 'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';
const EN3 = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const NP = [['baisakh', 'baishakh', 'vaisakh'], ['jestha', 'jeth'], ['ashadh', 'asar', 'ashar', 'asadh'], ['shrawan', 'saun', 'sawan', 'srawan'], ['bhadra', 'bhadau'], ['ashwin', 'asoj', 'ashoj', 'aswin'], ['kartik', 'kattik'], ['mangsir', 'mangshir'], ['poush', 'paush', 'pus'], ['magh'], ['falgun', 'phagun', 'fagun', 'phalgun'], ['chaitra', 'chait']];
const NPW = NP.flat().join('|');
const DAYS = [['sunday', 'aaitabar'], ['monday', 'sombar'], ['tuesday', 'mangalbar'], ['wednesday', 'budhabar'], ['thursday', 'bihibar'], ['friday', 'sukrabar'], ['saturday', 'sanibar']];
const DAYW = DAYS.flat().join('|');
const EVERY = { day: 'day', din: 'day', daily: 'day', week: 'week', hapta: 'week', weekly: 'week', month: 'month', mahina: 'month', monthly: 'month', 'nepali month': 'nepali', year: 'year', barsa: 'year', yearly: 'year' };
const pad = n => String(n).padStart(2, '0');
const real = (y, m, d) => { const t = new Date(Date.UTC(y, m, d)); return t.getUTCMonth() === m && t.getUTCDate() === d ? t.toISOString().slice(0, 10) : ''; };

export function when(text, today, clock = '00:00') {
  let s = ` ${text} `, date = '', time = '', repeat = '', bs = false;
  const take = (re, f) => { const m = s.match(re); if (!m || f(m) === false) return false; s = s.replace(m[0], '  '); return true; };
  const year = +today.slice(0, 4), set = d => { if (!d) return false; date = d; };
  const soon = f => { const a = f(0); return a && a >= today ? a : f(1); };
  const weekday = w => { const want = DAYS.findIndex(x => x.includes(w.toLowerCase())), now = new Date(today + 'T00:00Z').getUTCDay(); return add(today, (want - now + 7) % 7 || 7); };
  const english = (d, m, y) => { const i = EN3.indexOf(m.slice(0, 3).toLowerCase()); return set(y ? real(+y, i, +d) : soon(n => real(year + n, i, +d))); };
  const nepali = (d, m) => { const i = NP.findIndex(x => x.includes(m.toLowerCase())), y = toBS(today)?.y; if (!y) return false; bs = true; return set(soon(n => fromBS(y + n, i, +d))); };

  take(new RegExp(`\\b(?:every|each|har)\\s+(${DAYW})\\b`, 'i'), m => { repeat = 'week'; date = weekday(m[1]); })
    || take(/\b(?:every|each|har)\s+(nepali month|day|din|week|hapta|month|mahina|year|barsa)\b/i, m => { repeat = EVERY[m[1].toLowerCase()]; })
    || take(/\b(daily|weekly|monthly|yearly)\b/i, m => { repeat = EVERY[m[1].toLowerCase()]; });
  if (!date) take(/\b(\d{4})-(\d\d)-(\d\d)\b/, m => set(real(+m[1], m[2] - 1, +m[3])))
    || take(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})\b/, m => set(real(+m[3], m[2] - 1, +m[1])))
    || take(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(${EN})\\b(?:,?\\s+(\\d{4})\\b)?`, 'i'), m => english(m[1], m[2], m[3]))
    || take(new RegExp(`\\b(${EN})\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?:,?\\s+(\\d{4})\\b)?`, 'i'), m => english(m[2], m[1], m[3]))
    || take(new RegExp(`\\b(\\d{1,2})\\s+(${NPW})\\b`, 'i'), m => nepali(m[1], m[2]))
    || take(new RegExp(`\\b(${NPW})\\s+(\\d{1,2})\\b`, 'i'), m => nepali(m[2], m[1]))
    || take(/\b(day after tomorrow|parsi)\b/i, () => set(add(today, 2)))
    || take(/\b(tomorrow|tomorow|tmrw|bholi)\b/i, () => set(add(today, 1)))
    || take(/\b(today|aaja)\b/i, () => set(today))
    || take(new RegExp(`\\b(?:on|next|this)\\s+(${DAYW})\\b`, 'i'), m => set(weekday(m[1])))
    || take(new RegExp(`\\b(${DAYW})\\s*$`, 'i'), m => set(weekday(m[1])));
  const at = (h, m = '00') => { if (h > 23 || m > 59) return false; time = `${pad(h)}:${m}`; }, guess = h => h > 12 || h < 1 ? false : at(h < 7 ? h + 12 : h);
  take(/\b(?:at\s+)?(\d{1,2})(?::(\d\d))?\s*(am|pm)\b/i, m => m[1] > 12 || m[1] < 1 ? false : at(m[1] % 12 + (/pm/i.test(m[3]) ? 12 : 0), m[2]))
    || take(/\b(?:at\s+)?(\d{1,2}):(\d\d)\b/, m => at(+m[1], m[2]))
    || take(/\b(\d{1,2})\s*baje\b/i, m => guess(+m[1]))
    || take(/\bat\s+(\d{1,2})\b(?!\s*\w)/i, m => guess(+m[1]));
  if (!date && !time && !repeat) return null;
  if (!date) date = time && !repeat && time <= clock ? add(today, 1) : today;
  if (bs && repeat === 'month') repeat = 'nepali';
  let title = s.replace(/\s+/g, ' ').trim(), was;
  do { was = title; title = title.replace(/^(?:on|at|by|due|,|-)\s+|\s*(?:\b(?:on|at|by|due|ma)|,|-)$/i, '').trim(); } while (title !== was);
  return title ? { title, date, time, repeat } : null;
}

const CASH = '(?:rs\\.?|npr|रु\\.?)', NUM = '(\\d[\\d,]*(?:\\.\\d+)?)(k)?';
const COUNTED = /\b(chapters?|pages?|lessons?|versions?|parts?|days?|weeks?|units?|class|levels?|steps?|episodes?|seasons?|numbers?|no|top|ios|android|windows|python|iphone|rooms?|lines?|questions?|grade|phase|sprint|build|add|make|fix|read|write|learn|watch|bus|route|gate|flat)\b/i;
export function money(text) {
  const t = text.trim(), sure = new RegExp(`(^|\\s)${CASH}|\\brupees?\\b|/-|\\dk\\b`, 'i').test(t);
  const m = t.match(new RegExp(`^(.+?)\\s+${CASH}?\\s*${NUM}\\s*(?:rs\\.?|npr|rupees?|/-)?$`, 'i'));
  const f = !m && sure && t.match(new RegExp(`^${CASH}?\\s*${NUM}\\s*(?:rs\\.?|npr|rupees?|/-)?\\s+(?:for\\s+|on\\s+)?(.+)$`, 'i'));
  const [what, num, k] = m ? [m[1], m[2], m[3]] : f ? [f[3], f[1], f[2]] : [];
  if (!what) return null;
  const amount = Math.round(+num.replaceAll(',', '') * (k ? 1000 : 1) * 100) / 100, name = what.replace(/\s+(?:for|on)$/i, '').trim();
  if (!(amount > 0) || !/\p{L}/u.test(name) || /^(?:rs\.?|npr|rupees?)$/i.test(name)) return null;
  if (!sure && (amount < 10 || name.split(/\s+/).length > 3 || COUNTED.test(name))) return null;
  return { what: name, amount };
}

export const WORDS = { list: 'list', todo: 'list', dates: 'dates', date: 'dates', bills: 'dates', calendar: 'dates', posts: 'posts', post: 'posts', reels: 'posts', videos: 'posts', documents: 'documents', docs: 'documents', files: 'documents', projects: 'projects', claude: 'projects', 'claude code': 'projects', goals: 'goals', goal: 'goals', spent: 'spent', expenses: 'spent', kharcha: 'spent', days: 'days', history: 'days', passwords: 'passwords', password: 'passwords', locked: 'passwords', vault: 'passwords', help: 'help', '?': 'help', backup: 'backup', restore: 'restore' };

// c: { on, left, today, clock, files, folders, tasks }. left: something was left unfinished today
export function understand(raw, c) {
  const text = raw.trim(), low = text.toLowerCase(); if (!text) return [];
  const exact = WORDS[low] && { do: 'show', panel: WORDS[low] };
  const near = !exact && /^[a-z]{4,}$/.test(low) && Object.keys(WORDS).find(w => w.startsWith(low) && !['backup', 'restore'].includes(w));
  const w = low.split(/[^\p{L}\p{N}]+/u).filter(Boolean), has = n => { n = n.toLowerCase(); return w.length > 0 && w.every(x => n.includes(x)); }, look = low.length > 2 && w.length < 5;
  const found = look ? [...c.files.filter(f => has(f.name)).slice(0, 2).map(file => ({ do: 'open', file })), ...c.folders.filter(f => has(f.name)).slice(0, 1).map(folder => ({ do: 'continue', folder }))] : [];
  const date = when(text, c.today, c.clock), cash = !date && money(text);
  const d = date && { do: 'date', ...date }, m = cash && { do: 'spent', ...cash }, sleep = { do: 'sleep', text }, n = near && { do: 'show', panel: WORDS[near] };
  const order = c.on
    ? [exact, d, m, w.length < 3 && found, n, sleep, w.length > 2 && found]
    : [exact, look && c.tasks.filter(t => has(t.title)).slice(0, 2).map(t => ({ do: 'task', task: t })), d && (d.date > c.today || d.time || d.repeat) && d, m, c.left && sleep, { do: 'go', text }, n, found, d, sleep];
  return [...new Set(order.flat().filter(Boolean))].slice(0, 4);
}
