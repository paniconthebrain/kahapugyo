// The rules of Kaha, without any screen: one thing at a time, ideas wait a night,
// and noticing when you have wandered off.
const NIGHT = 5 * 36e5;         // a night ends at 5 in the morning
export const FULL = 45;         // minutes until the sentence is fully lit

export const dayOf = t => new Date(t - NIGHT).toLocaleDateString('en-CA');
export const mins = (s, at) => Math.max(0, ((s.to || at) - s.from - (s.away || 0)) / 6e4);
export const light = m => Math.min(1, m / FULL);
export const say = m => m < 1 ? 'just started' : m < 60 ? `${Math.floor(m)} min` : `${Math.floor(m / 60)} h${Math.floor(m % 60) ? ` ${Math.floor(m % 60)} min` : ''}`;

// how: 'pugyo' (finished) or 'left'
export function end(d, at, how) {
  const n = d.now; if (!n) return;
  const to = Math.max(n.from, at);
  if (how === 'pugyo' || to - n.from - n.away >= 6e4) d.trail = [...d.trail, { id: n.id, title: n.title, from: n.from, to, away: n.away, end: how }].slice(-1000);
  const t = d.tasks.find(x => x.id === n.id);
  if (t) {
    t.col = how === 'pugyo' ? 2 : 0; t.doneOn = how === 'pugyo' ? dayOf(at) : '';
    d.tasks = [t, ...d.tasks.filter(x => x !== t)];
  }
  d.now = null;
}
export function begin(d, { id, title }, at, homes = []) {
  if (d.now?.id === id) return;
  end(d, at, 'left');
  let t = d.tasks.find(x => x.id === id);
  if (!t) d.tasks.unshift(t = { id, title });
  t.col = 1;
  d.now = { id, title, from: at, away: 0, homes, asked: at };
}

// One day, in order. Once you leave something unfinished, everything until you are back on it is wandering.
export function day(trail, now, key, at) {
  const segs = [...trail, ...(now ? [{ ...now, to: at, end: 'on' }] : [])].filter(s => dayOf(s.from) === key).sort((a, b) => a.from - b.from).map(s => ({ ...s }));
  let home = null, was = false, on = 0, off = 0, times = 0;
  for (const s of segs) {
    s.off = home !== null && s.id !== home;
    if (s.off) { off += mins(s, at); if (!was) times++; } else on += mins(s, at);
    was = s.off;
    if (!s.off) home = s.end === 'left' ? s.id : null;
  }
  return { segs, on, off, times, open: home !== null };
}

// Ideas dropped before the last night are awake. The rest stay shut.
export const waking = (ideas, at) => ideas.filter(i => i.state === 'asleep' && dayOf(i.at) < dayOf(at));
export const asleep = (ideas, at) => ideas.filter(i => i.state === 'asleep' && dayOf(i.at) >= dayOf(at));

// Claude Code folders whose name is in the sentence belong to it from the start.
const PLAIN = new Set(['project', 'website', 'main', 'code', 'test', 'build', 'page', 'work', 'with', 'from', 'this', 'that', 'final']);
const words = s => s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 3 && !PLAIN.has(w));
export const homesFor = (title, folders) => { const t = new Set(words(title)); return folders.filter(f => words(f.name).some(w => t.has(w))).map(f => f.cwd); };

// The newest folder you typed in since this thing began that is not part of it.
export function stray(now, folders) {
  if (!now) return null;
  const f = folders.filter(x => x.asked > now.asked && !now.homes.includes(x.cwd)).sort((a, b) => b.asked - a.asked)[0];
  return f ? { ...f, first: !now.homes.length } : null;
}
