import ICONS from './icons.js';
import { add, diff, weekOf, show, falls, next, toBS, MONTHS } from './dates.js';
import * as vault from './vault.js';

const COLORS = ['blue', 'orange', 'green', 'pink', 'yellow', 'purple'];
const REPEAT = [['', 'Once'], ['week', 'Every week'], ['month', 'Every month'], ['nepali', 'Every Nepali month'], ['year', 'Every year']];
const DAILY = ['day', 'Every day'];
const COLS = ['To do', 'Doing', 'Done'];
let D, view = 'Week', kind = 'Task', posts = { posts: [], error: '' }, docs = { docs: [], error: '' }, act = { found: true, folders: [] };
let open = null, lockTimer = 0, saving = Promise.resolve();
let note = '', noted = false, loaded = false, stale = false, failed = false, past = '', gone = null, spare = { time: 0, error: '' };

const $ = s => document.querySelector(s);
const id = () => crypto.randomUUID();
const today = () => new Date().toLocaleDateString('en-CA');
const h = (t, c, ...k) => { const e = document.createElement(t); if (c) e.className = c; e.append(...k.flat(Infinity).filter(x => x != null && x !== false)); return e; };
const ic = n => { const s = document.createElement('span'); s.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[n]}</svg>`; return s.firstElementChild; };
const btn = (c, f, ...k) => { const e = h('button', c, ...k); e.type = 'button'; e.onclick = f; return e; };
const ib = (n, label, f, on) => { const e = btn('ib' + (on ? ' on' : ''), f, ic(n)); e.ariaLabel = e.dataset.tip = label; e.onpointerenter = e.onfocus = () => e.classList.toggle('start', e.getBoundingClientRect().left < 180); return e; };
const proj = i => D.projects.find(p => p.id === i) || D.projects[0] || { name: 'No project', color: 'pink' };
const paint = (e, c) => { e.style.color = `var(--${COLORS.includes(c) ? c : 'pink'})`; return e; };
// Short on the page, the whole thing when you point at it.
const full = (e, t) => { e.title = t; return e; };
const sub = p => p.sub && h('span', 'm', p.sub.replaceAll('\\', '/') + '/');
const tag = i => paint(h('span', 'tag', proj(i).name), proj(i).color);
const time = t => t ? new Date('2000-01-01T' + t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : '';
const hd = (t, x) => h('div', 'hd', h('h2', '', t), h('span', 'm', x || ''));
const stop = (c, n, count, ...k) => h('div', 'col ' + c, h('h2', '', n, h('span', 'm', count || '')), h('div', 'rail'), ...k);
const empty = t => h('p', 'empty', t || '');
let tt; const toast = (t, label, f) => { const e = $('#toast'), b = label && btn('lk', () => { e.replaceChildren(); f(); }, label); e.replaceChildren(t, ...(b ? [b] : [])); clearTimeout(tt); tt = setTimeout(() => e.replaceChildren(), b ? 10000 : 4000); return b; };
const ago = t => { const m = Math.round((Date.now() - t) / 6e4); if (m < 60) return m < 2 ? 'Just now' : m + ' min ago'; const d = diff(new Date(t).toLocaleDateString('en-CA'), today()); return d === 0 ? Math.round(m / 60) + 'h ago' : d === 1 ? 'Yesterday' : d + ' days ago'; };

const OFF = 'Kaha stopped. Start it again on your PC.';
async function api(path, method = 'GET', body, more) {
  const r = await fetch('/api/' + path, { method, headers: { 'X-Kaha': '1', ...more }, body: body && JSON.stringify(body) }).catch(() => { throw new Error(OFF); });
  const j = await r.json(), n = r.headers.get('X-Kaha-Note'); if (n && !noted) note = decodeURIComponent(n);
  if (!r.ok && r.status !== 409) throw new Error(j.error); return { status: r.status, j };
}
// Apply a change, show it, save it. If another tab saved first, redo the change on the newer data.
const pending = [];
function change(f) { f(D); pending.push(f); render(); return flush(); }
function flush() {
  let moved = false;
  saving = saving.then(async () => {
    for (let i = 0; i < 4 && pending.length; i++) {
      const sent = pending.length, r = await api('data', 'PUT', D);
      if (r.status === 200) { D.rev = r.j.rev; pending.splice(0, sent); return; }
      D = r.j; pending.forEach(g => g(D)); moved = true;
    }
    if (pending.length) throw new Error('another Kaha tab keeps changing things. Close it and try again.');
  }).then(() => { if (failed) { failed = false; toast('Saved'); } if (!moved) return; if (busy()) stale = true; else render(); })
    .catch(e => { failed = true; toast(e.message === OFF ? 'Not saved yet. Start Kaha again and it will save.' : 'Not saved: ' + e.message); });
  return saving;
}
// Pick up what another Kaha tab saved. Says whether anything changed.
async function sync() {
  const look = saving.then(async () => { if (pending.length) return false; const r = await api('data'); if (pending.length || r.j.rev === D.rev) return false; D = r.j; return true; });
  saving = look.catch(() => {}); const moved = await look.catch(() => false);
  if (open && D.vault?.ct !== open.ct) { try { open = { ...open, items: await vault.again(open.lock, D.vault), ct: D.vault.ct }; if (view === 'Locked' && !$('dialog').open) render(); } catch { lock(); } }
  return moved;
}
const find = (list, i) => D[list].find(x => x.id === i);
const edit = (list, i, f) => change(d => { const x = d[list].find(y => y.id === i); if (x) f(x, d); });
// Makes a change and offers Undo for a while. Only what the change touched goes back, so anything done since then stays.
function undoable(word, f) {
  const was = structuredClone(D), back = []; change(f);
  for (const l of ['projects', 'tasks', 'dates', 'goals', 'ideas']) was[l].forEach((x, i) => {
    const y = D[l].find(z => z.id === x.id);
    if (!y) return back.push(d => { if (!d[l].some(z => z.id === x.id)) d[l].splice(i, 0, structuredClone(x)); });
    for (const k of Object.keys({ ...x, ...y })) { const now = JSON.stringify(y[k]); if (now !== JSON.stringify(x[k])) back.push(d => { const z = d[l].find(q => q.id === x.id); if (z && JSON.stringify(z[k]) === now) z[k] = structuredClone(x[k]); }); }
  });
  toast(word, 'Undo', () => change(d => back.forEach(g => g(d))));
}
const remove = (list, i) => undoable('Deleted', d => { d[list] = d[list].filter(x => x.id !== i); });

// ---- dialog ----
function ask(title, fields, save, del, label = 'Save') {
  const g = $('dialog'), f = h('form'), err = h('p', 'err'), inp = {}; err.setAttribute('role', 'alert'); g.className = '';
  f.append(h('h2', '', title), ...fields.map(([k, name, val, type]) => {
    let e;
    if (Array.isArray(type)) { e = h('select', '', type.map(([v, t]) => { const o = h('option', '', t); o.value = v; return o; })); e.value = val ?? ''; }
    else if (type === 'area') { e = h('textarea'); e.value = val ?? ''; } else { e = h('input'); e.type = type || 'text'; e.value = val ?? ''; e.autocomplete = type === 'password' ? 'new-password' : 'off'; }
    inp[k] = e; return h('label', 'fl', name, e);
  }), err, h('div', 'row', del && btn('btn bad', () => { if (confirm('Delete this?')) { g.close(); del(); } }, 'Delete'), btn('btn', () => g.close(), 'Cancel'), h('button', 'btn go', label)));
  f.onsubmit = async e => { e.preventDefault(); const v = Object.fromEntries(Object.entries(inp).map(([k, x]) => [k, x.type === 'password' || x.tagName === 'TEXTAREA' ? x.value : x.value.trim()])); const bad = await save(v, inp); if (bad) err.textContent = bad; else g.close(); };
  g.replaceChildren(f); if (g.open) Object.values(inp)[0].focus(); else g.showModal(); return inp;
}
$('dialog').onclose = () => { $('dialog').replaceChildren(); render(); };
const projects = () => D.projects.map(p => [p.id, p.name]);

const editTask = t => ask('Edit task', [['title', 'Task', t.title], ['project', 'Project', t.project, projects()]], v => { if (!v.title) return 'Write the task first.'; edit('tasks', t.id, x => Object.assign(x, v)); }, () => remove('tasks', t.id));
const editIdea = x => ask('Edit idea', [['text', 'Idea', x.text, 'area'], ['project', 'Project', x.project, projects()], ['state', 'How is it?', x.state, ['Rough', 'Good', 'Dropped'].map(s => [s, s])]], v => { if (!v.text.trim()) return 'Write the idea first.'; edit('ideas', x.id, y => Object.assign(y, v)); }, () => remove('ideas', x.id));
function editDate(d) {
  const isNew = !d.id;
  ask(isNew ? 'Add a date' : 'Edit date', [['title', 'What', d.title], ['date', 'Date', d.date, 'date'], ['time', 'Time (optional)', d.time, 'time'], ['repeat', 'Repeat', d.repeat, d.repeat === 'day' ? [...REPEAT, DAILY] : REPEAT], ['project', 'Project', d.project, projects()]], v => {
    if (!v.title || !v.date) return 'It needs a name and a date.';
    if (v.repeat === 'nepali' && !toBS(v.date)) return 'Nepali months only work for dates from 2023 to early 2033.';
    if (isNew) { const n = { id: id(), ...v, ...(d.early && { early: true }), done: [] }; change(x => x.dates.push(n)); toast('Added to Dates'); } else edit('dates', d.id, x => Object.assign(x, v));
  }, isNew ? null : () => remove('dates', d.id));
}
const tickDate = (d, s) => undoable('Done', x => { const y = x.dates.find(z => z.id === d.id); if (y) y.done = [...(y.done || []), s].slice(-60); });
const editGoal = g => ask('Edit goal', [['title', 'Goal', g.title], ['steps', 'Steps, one on each line', g.steps.map(s => s.t).join('\n'), 'area']], v => {
  if (!v.title) return 'Write the goal first.';
  // A step keeps its tick when it moves, or when only its wording changes.
  edit('goals', g.id, x => {
    const lines = v.steps.split('\n').map(s => s.trim()).filter(Boolean), old = [...x.steps], same = lines.map(t => { const i = old.findIndex(s => s?.t === t); return i < 0 ? null : old.splice(i, 1, null)[0]; });
    x.title = v.title; x.steps = lines.map((t, i) => ({ t, done: !!(same[i] || old[i])?.done }));
  });
}, () => remove('goals', g.id));
function editProject(p = {}) {
  ask(p.id ? 'Edit project' : 'New project', [['name', 'Name', p.name], ['color', 'Colour', p.color || COLORS[D.projects.length % 6], COLORS.map(c => [c, c[0].toUpperCase() + c.slice(1)])], ['next', 'Next step', p.next]], v => {
    if (!v.name) return 'Give it a name.';
    if (p.id) edit('projects', p.id, x => Object.assign(x, v)); else { const n = { id: id(), folders: p.folders || [], ...v }; change(d => d.projects.push(n)); }
  }, p.id && D.projects.length > 1 ? () => undoable('Deleted', d => { d.projects = d.projects.filter(x => x.id !== p.id); const to = d.projects[0].id; for (const l of ['tasks', 'dates', 'ideas']) d[l].forEach(x => { if (x.project === p.id) x.project = to; }); }) : null);
}
const pickFolder = (key, title) => ask(title, [['f', 'Folder path on this PC', D.settings[key]]], async v => { await change(d => { d.settings[key] = v.f.replace(/^["']|["']$/g, ''); }); await load(); });
const pickPlatforms = () => ask('Platforms', [['p', 'One on each line', D.settings.platforms.join('\n'), 'area']], v => { const l = [...new Set(v.p.split('\n').map(s => s.trim()).filter(Boolean))]; if (!l.length) return 'Keep at least one.'; change(d => { d.settings.platforms = l; }); });

// ---- sprint ----
const late = t => diff(t.week, weekOf(today())) / 7;
const since = n => full(h('span', n >= 3 ? 'm late' : 'm', n > 1 ? n + ' weeks ago' : 'Last week'), 'Carried over');
const board = () => { const w = weekOf(today()); return D.tasks.filter(t => t.col < 2 ? true : t.col === 2 && weekOf(t.doneOn || t.week) === w); };
const move = (i, c) => edit('tasks', i, t => { t.col = c; t.doneOn = c === 2 ? today() : ''; });
function card(t) {
  const isToday = D.today.date === today() && D.today.task === t.id, n = late(t);
  const e = h('div', 'card' + (t.col === 2 ? ' done' : ''), btn('t', () => editTask(t), t.title), h('div', 'r', tag(t.project), n > 0 && t.col < 2 && since(n),
    h('span', 'acts', t.col < 2 && ib('star', isToday ? 'Remove as today\'s main task' : 'Make it today\'s main task', () => change(d => { d.today = { date: today(), task: isToday ? '' : t.id }; }), isToday),
      ib(t.col === 2 ? 'undo-2' : 'arrow-right', t.col === 2 ? 'Move back to To do' : 'Move to ' + COLS[t.col + 1], () => move(t.id, (t.col + 1) % 3)))));
  e.draggable = true; e.ondragstart = x => x.dataTransfer.setData('text/plain', t.id); return e;
}
const drop = (e, f) => { e.ondragover = x => { x.preventDefault(); e.classList.add('over'); }; e.ondragleave = x => { if (!e.contains(x.relatedTarget)) e.classList.remove('over'); }; e.ondrop = x => { x.preventDefault(); e.classList.remove('over'); const t = find('tasks', x.dataTransfer.getData('text/plain')); if (t) f(t); }; return e; };
function goal(g) {
  const n = g.steps.filter(s => s.done).length, nx = g.steps.find(s => !s.done), road = full(h('div', 'steps', g.steps.map(s => h('i', s.done ? 'on' : ''))), g.steps.length ? `${n} of ${g.steps.length} steps` : 'No steps yet');
  road.role = 'img'; road.ariaLabel = road.title;
  return h('div', 'goal', h('div', 'r', h('b', '', g.title), ib('pencil', 'Edit goal', () => editGoal(g))), road,
    h('div', 'r nx', nx ? [ib('circle-check', 'Step done', () => undoable('Step done', d => { const s = d.goals.find(x => x.id === g.id)?.steps.find(y => !y.done); if (s) s.done = true; })), h('span', 'm', nx.t)] : g.steps.length ? h('span', 'm', 'All done') : btn('lk', () => editGoal(g), 'Add steps')));
}
const left = p => D.settings.platforms.filter(n => !D.posts[p.id]?.[n]);
const dots = p => full(h('span', 'dots', D.settings.platforms.map(n => h('i', D.posts[p.id]?.[n] ? 'on' : ''))), left(p).join(', ') + ' left');
const badge = f => { const n = f.sessions.reduce((a, s) => a + s.agentCount, 0); return f.live ? h('span', 'm live', n ? `${n} ${n > 1 ? 'agents' : 'agent'} working` : 'Working now') : h('span', 'm', ago(f.time)); };
const fname = f => D.projects.find(p => p.folders?.includes(f.cwd))?.name || f.name;

// The week as a hillside. Every day is a flat step, today is the widest and the highest, and the road is lit up to today.
function hill(days, now) {
  const down = [0, 46, 72, 88, 98, 104, 108], road = h('div', 'road'), list = h('ol', '', days), at = [];
  days.forEach((e, i) => { const w = (i === now ? 2.5 : 1) / 8.5 * 1000, y = 172 + down[Math.abs(i - now)]; e.style.setProperty('--y', y); at.push({ x: i ? at[i - 1].x + at[i - 1].w : 0, w, y }); });
  let way = `M-900 ${at[0].y + 44}C-400 ${at[0].y + 44} -200 ${at[0].y} -12 ${at[0].y}`, walk = '';
  at.forEach((p, i) => { const end = p.x + p.w * (i === now ? .74 : i < now ? .5 : .64), n = at[i + 1], mid = n && (end + n.x - 6) / 2; way += `L${end} ${p.y}`; if (i === now) walk = way; way += n ? `C${mid} ${p.y} ${mid} ${n.y} ${n.x - 6} ${n.y}` : `C1100 ${p.y} 1300 ${p.y + 44} 1900 ${p.y + 44}`; });
  road.innerHTML = `<svg viewBox="0 0 1000 400" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="land" gradientUnits="userSpaceOnUse" x1="0" y1="172" x2="0" y2="400"><stop style="stop-color:var(--up)"/><stop offset="1" style="stop-color:var(--bg)"/></linearGradient>
    <linearGradient id="walk" gradientUnits="userSpaceOnUse" x1="${at[now].x - 520}" x2="${at[now].x}" y1="0" y2="0"><stop style="stop-color:var(--off)"/><stop offset="1" style="stop-color:var(--lit)"/></linearGradient><radialGradient id="sun"><stop style="stop-color:var(--glow)"/><stop offset="1" style="stop-color:var(--glow);stop-opacity:0"/></radialGradient></defs>
    <path d="${way}V400H-900Z" fill="url(#land)"/><ellipse class="sun" cx="${at[now].x + 75}" cy="130" rx="200" ry="240" fill="url(#sun)"/><path class="way" d="${way}" vector-effect="non-scaling-stroke"/><path class="walk" d="${walk}" vector-effect="non-scaling-stroke"/></svg>`;
  list.style.gridTemplateColumns = days.map((e, i) => `minmax(0,${i === now ? 2.5 : 1}fr)`).join(' '); road.append(list); return road;
}

// Under Today: today's own dates, then the ones you missed, then papers that expire within a month. Later days show their own dates.
const due = (d, s, now) => { const n = diff(now, s); return h('div', 'due', ib('circle-check', 'Done', () => tickDate(d, s)), paint(btn('ev', () => editDate(d), d.title, ' ', (n !== 0 || d.time) && h('small', n < 0 ? 'late' : '', n < -1 ? `${-n} days ago` : n < 0 ? 'yesterday' : n > 1 ? `in ${n} days` : n ? 'tomorrow' : time(d.time))), proj(d.project).color)); };
function waiting(now, end) {
  const l = D.dates.map(d => [d, next(d, now)]).filter(x => x[1]).sort((a, b) => a[1].localeCompare(b[1]));
  const missed = l.filter(x => x[1] < now).reverse(), soon = l.filter(([d, s]) => s > end && diff(now, s) <= 30 && (d.early || /\bexpir/i.test(d.title)));
  const some = [...missed.slice(0, 2), ...soon.slice(0, 1)], more = missed.length + soon.length - some.length;
  return [some.map(([d, s]) => due(d, s, now)), more > 0 && btn('lk', () => go('Dates'), `${more} more`)];
}

const V = {
  Week() {
    const now = today(), w = weekOf(now), week = [], list = board(), main = D.today.date === now && list.find(t => t.id === D.today.task);
    for (let i = 0; i < 7; i++) {
      const s = add(w, i), t = s === now, b = toBS(s), own = s < now ? [] : D.dates.filter(d => falls(d, s) && !(d.done || []).includes(s)).sort((a, z) => (a.time || '').localeCompare(z.time || ''));
      const e = h('li', t ? 'now' : '', h('div', 'n', +s.slice(8)), h('div', 'm', t ? 'Today' : show(s, { weekday: 'short' }), b && ` · ${b.d} ${MONTHS[b.m].slice(0, 3)}`),
        t && (main ? btn('focus', () => editTask(main), main.title) : h('p', 'focus', 'Drop one task here')),
        own.map(d => t ? due(d, s, now) : paint(btn('ev', () => editDate(d), d.title, ' ', d.time && h('small', '', time(d.time))), proj(d.project).color)), t && waiting(now, add(w, 6)));
      week.push(t ? drop(e, x => change(d => { d.today = { date: now, task: x.id }; const y = d.tasks.find(z => z.id === x.id); if (y?.col === 2) { y.col = 0; y.doneOn = ''; } })) : e);
    }
    const stuck = D.tasks.filter(t => t.col < 2 && late(t) >= 3), fri = new Date(now + 'T12:00').getDay() === 5, carried = list.filter(t => t.col < 2 && late(t) > 0).length, todo = posts.posts.filter(p => left(p).length);
    const lanes = h('div', 'cols', COLS.map((n, i) => { const l = list.filter(t => t.col === i); return drop(stop(['', 'going', 'lit'][i], n, l.length, l.map(card), !l.length && !i && empty('Add your first task in the box at the top.')), t => move(t.id, i)); }));
    full(lanes.querySelector('h2'), `${list.filter(t => t.col < 2).length} open${carried ? `, ${carried} carried over` : ''}`);
    return [(fri || stuck.length > 0) && h('p', 'note', stuck.length ? `${stuck.length} ${stuck.length > 1 ? 'tasks' : 'task'} waiting 3 weeks or more` : 'It\'s Friday', btn('lk', () => go('Review'), 'Open review')), D.settings.backup && spare.error && Date.now() - spare.time > 2592e5 && h('p', 'note', 'Your second backup is not working', btn('lk', settings, 'Open settings')), hill(week, diff(w, now)),
      lanes,
      h('div', 'part', h('h2', '', 'Goals'), D.goals.length ? h('div', 'goals', D.goals.map(goal)) : empty('Pick Goal in the top box to add one.')),
      h('div', 'part two', h('div', '', h('h2', '', 'Last worked on'), act.folders.slice(0, 3).map(f => h('div', 'li', h('div', 'g', h('b', '', fname(f)), h('div', 'm cut', f.sessions[0].title || f.sessions[0].prompt)), badge(f))), !act.folders.length && empty('Your Claude Code projects show up here.')),
        h('div', '', h('h2', '', 'Still to post', todo.length > 3 && h('span', 'm', todo.length)), todo.slice(0, 3).map(p => h('div', 'li', full(h('b', 'g cut', p.name), p.name), dots(p), ib('arrow-right', 'Go to Posts', () => go('Posts')))), !todo.length && empty(!D.settings.folder ? 'Pick your posts folder in the Posts tab.' : posts.error ? 'Your posts folder was not found on this PC.' : posts.posts.length ? 'Everything is posted.' : loaded && 'Your posts folder is empty.')))];
  },
  Projects() {
    const loose = act.folders.filter(f => !D.projects.some(p => p.folders?.includes(f.cwd)));
    return [h('div', 'bar', btn('btn', () => editProject(), 'New project')), !act.found && empty('No Claude Code logs were found on this PC yet.'),
      D.projects.map(p => h('div', 'proj', h('div', '', h('div', 'row', paint(h('h2', 'name', p.name), p.color), ib('pencil', 'Edit project', () => editProject(p))), p.next && h('p', 'm', 'Next: ' + p.next)), h('div', '', act.folders.filter(f => p.folders?.includes(f.cwd)).map(folder)))),
      loose.length > 0 && h('div', 'proj', h('div', '', h('h2', '', 'Not in a project yet')), h('div', '', loose.map(folder)))];
  },
  Ideas() { return [h('div', 'cols', [['Rough', ''], ['Good', 'lit'], ['Dropped', 'fade']].map(([n, c]) => { const l = D.ideas.filter(x => x.state === n); return stop(c, n, l.length, l.map(x => h('div', 'card' + (n === 'Dropped' ? ' done' : ''), btn('t', () => editIdea(x), x.text), h('div', 'r', tag(x.project), h('span', 'acts', n === 'Good' ? ib('arrow-right', 'Do this week', () => { change(d => { d.ideas = d.ideas.filter(y => y.id !== x.id); d.tasks.push(task(x.text, x.project, x.id)); }); go('Week'); }) : n === 'Rough' && ib('arrow-right', 'Mark good', () => edit('ideas', x.id, y => { y.state = 'Good'; })))))), !l.length && n === 'Rough' && empty('Pick Idea in the top box and write it down, however rough.')); }))]; },
  Posts() {
    const bar = h('div', 'bar', h('span', 'm name', D.settings.folder || 'No folder picked yet'), btn('btn' + (D.settings.folder ? '' : ' go'), () => pickFolder('folder', 'Posts folder'), D.settings.folder ? 'Change folder' : 'Pick folder'), btn('btn', pickPlatforms, 'Platforms'), D.settings.folder && btn('btn', load, 'Check again'));
    const l = [...posts.posts].sort((a, b) => (left(b).length > 0) - (left(a).length > 0) || b.time - a.time);
    return [bar, posts.error && h('p', 'err', posts.error), D.settings.folder && loaded && !posts.error && !l.length && empty('No videos or images in this folder yet.'), h('div', 'grid', l.map(p => {
      const th = btn('th', () => play(p), p.kind === 'image' ? Object.assign(new Image(), { src: '/media/' + p.id, alt: '', loading: 'lazy' }) : Object.assign(h('video'), { src: '/media/' + p.id + '#t=0.5', preload: 'metadata', muted: true })); th.ariaLabel = 'View ' + p.name;
      const has = D.tasks.some(t => t.post === p.id && t.col < 2);
      return h('div', '', h('div', 'pic', th, h('span', 'acts', left(p).length > 0 && !has && ib('arrow-right', 'Do this week', () => change(d => d.tasks.push({ ...task(`Post ${p.name} everywhere`, d.projects[0].id, 't' + p.id + Date.now()), post: p.id }))), ib('square-arrow-out-up-right', 'Open', () => launch('open', p)), ib('folder', 'Show in folder', () => launch('reveal', p)))),
        full(h('b', 'name', sub(p), p.name), p.name), h('div', 'pl', D.settings.platforms.map(n => { const y = !!D.posts[p.id]?.[n], e = btn('', () => tick(p, n, !y), n); e.ariaPressed = y; e.ariaLabel = e.title = n + (y ? ' yes' : ' no'); return e; })));
    }))];
  },
  Documents() {
    return [h('div', 'bar', h('span', 'm name', D.settings.docs || 'Pick the folder where you keep your documents. They stay where they are.'), btn('btn' + (D.settings.docs ? '' : ' go'), () => pickFolder('docs', 'Documents folder'), D.settings.docs ? 'Change folder' : 'Pick folder'), D.settings.docs && btn('btn', load, 'Check again')), docs.error && h('p', 'err', docs.error), D.settings.docs && loaded && !docs.error && !docs.docs.length && empty('No documents in this folder yet.'),
      h('div', 'list', docs.docs.map(p => h('div', 'li', h('b', 'g name', sub(p), p.name), h('span', 'm', ago(p.time)), h('span', 'acts', ib('square-arrow-out-up-right', 'Open', () => launch('open', p)), ib('folder', 'Show in folder', () => launch('reveal', p)), ib('calendar-clock', 'Add expiry date', () => editDate({ title: p.name.replace(/\.\w+$/, '') + ' expires', date: '', project: D.projects[0].id, early: true }))))))];
  },
  Dates() {
    const now = today(), l = D.dates.map(d => [d, next(d, now)]).filter(x => x[1]).sort((a, b) => (a[1] + (a[0].time || '')).localeCompare(b[1] + (b[0].time || '')));
    return [!l.length && empty('Nothing coming up. Pick Date in the top box to add a visit, a bill or your salary day.'), h('div', 'list trail', l.map(([d, s]) => {
      const b = toBS(s), n = diff(now, s);
      return h('div', 'li' + (n === 0 ? ' on' : ''), h('div', 'dt', h('strong', '', +s.slice(8)), show(s, { month: 'short' })), paint(h('i', 'dot'), proj(d.project).color), h('div', 'g', h('b', 'name', d.title), h('div', 'm', [show(s, { weekday: 'long' }), time(d.time), b && `${b.d} ${MONTHS[b.m]}`, d.repeat && [...REPEAT, DAILY].find(r => r[0] === d.repeat)?.[1]].filter(Boolean).join(', '))),
        h('span', n < 0 ? 'late' : n === 0 ? 'live' : 'm', n < 0 ? 'Late' : n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : `In ${n} days`),
        h('span', 'acts', ib('calendar-plus', 'Add to Google Calendar', () => window.open(gcal(d, s), '_blank', 'noopener')), ib('pencil', 'Edit', () => editDate(d)), ib('check', 'Done', () => tickDate(d, s))));
    }))];
  },
  Goals() { return [h('div', 'goals big', D.goals.map(goal)), !D.goals.length && empty('Pick Goal in the top box to add one. Small steps work best.')]; },
  Review() {
    // A done or dropped task belongs to the week it was done or dropped in. The arrows skip weeks with nothing in them.
    const now = weekOf(today()), w = past || now, when = t => weekOf((t.col === 3 ? t.droppedOn : t.doneOn) || t.week), old = D.tasks.filter(t => t.col > 1), of = c => old.filter(t => t.col === c && when(t) === w), done = of(2), drops = of(3), opn = past ? [] : D.tasks.filter(t => t.col < 2).sort((a, b) => late(b) - late(a));
    const weeks = [...new Set(old.map(when)), now].filter(x => x <= now).sort(), before = weeks.filter(x => x < w).pop(), after = weeks.find(x => x > w), end = add(w, 6), day = s => show(s, { day: 'numeric', month: 'long' });
    const name = !past ? 'this week' : w === add(now, -7) ? 'last week' : `${w.slice(5, 7) === end.slice(5, 7) ? +w.slice(8) : day(w)} – ${day(end)}${diff(w, now) > 300 ? ' ' + end.slice(0, 4) : ''}`;
    const step = (n, label, x) => { const e = ib(n, label, () => { past = x === now ? '' : x; render(); }); if (!x) e.style.visibility = 'hidden'; return e; };
    return [h('div', 'hd', h('h2', '', 'Done ' + name), h('span', 'm', done.length || ''), h('span', 'step', step('arrow-left', 'Earlier week', before), step('arrow-right', 'Later week', after))),
      h('div', 'list trail', done.map(t => h('div', 'li on', h('i', 'dot'), h('b', 'g name', t.title), tag(t.project)))), !done.length && empty(past ? 'Nothing was finished that week.' : 'Nothing finished yet this week.'), !past && hd('Still open', opn.length),
      h('div', 'list trail open', opn.map(t => h('div', 'li', h('i', 'dot'), h('b', 'g name', t.title), late(t) > 0 ? since(late(t)) : h('span'), tag(t.project), h('span', 'row', late(t) >= 3 && btn('btn', () => edit('tasks', t.id, x => { x.week = weekOf(today()); }), 'I\'ll do it'), btn('btn bad', () => undoable('Dropped', d => { const x = d.tasks.find(y => y.id === t.id); if (x) { x.col = 3; x.droppedOn = today(); } }), 'Drop'))))), !past && !opn.length && empty('Nothing left open.'),
      drops.length > 0 && [hd('Dropped', drops.length), h('div', 'list trail open', drops.map(t => h('div', 'li', h('i', 'dot'), h('b', 'g name off', t.title), h('span'), tag(t.project), h('span', 'row', btn('btn', () => edit('tasks', t.id, x => { x.col = 0; x.week = weekOf(today()); x.droppedOn = ''; }), 'Bring back')))))]];
  },
  Locked() {
    if (!D.vault) return [empty('For passwords and personal details. One master password opens it. If you forget that, nobody can open it again.'), btn('btn go', () => setMaster(false), 'Set a master password')];
    if (!open) { const f = h('form', 'row'), i = h('input', 'box'), e = h('p', 'err'); i.type = 'password'; i.id = 'master'; i.ariaLabel = 'Master password'; i.placeholder = 'Master password'; e.setAttribute('role', 'alert');
      f.append(i, h('button', 'btn go', 'Unlock')); f.onsubmit = async x => { x.preventDefault(); e.textContent = 'Opening...'; await sync(); try { open = await vault.unlock(i.value, D.vault); touch(); render(); } catch { e.textContent = 'That master password is not right.'; i.select(); } }; return [f, e]; }
    return [h('div', 'bar', h('span', 'm', 'Locks by itself after 5 minutes without use.'), btn('btn go', () => editSecret(), 'Add to Locked'), btn('btn', () => setMaster(true), 'Change master password'), btn('btn', lock, 'Lock now')), !open.items.length && empty('Nothing here yet. Add a login, or a note with your details.'),
      h('div', 'list', [...open.items].sort((a, b) => a.name.localeCompare(b.name)).map(s => { const dot = s.secret ? '••••••••' : '', m = h('span', 'name', dot), n = s.note && h('div', 'm name', s.note); if (n) { n.style.whiteSpace = 'pre-wrap'; n.hidden = true; }
        return h('div', 'li key', h('div', 'g', h('b', 'name', s.name), n), h('span', 'val', s.user && [h('span', 'name', s.user), ib('copy', 'Copy user', () => copy(s.user, 'Username copied'))]), h('span', 'val', s.secret && [m, ib('copy', 'Copy password', () => copySecret(s.secret))]),
          h('span', 'acts', ib('eye', 'Show or hide', () => { touch(); const on = m.dataset.on = m.dataset.on ? '' : '1'; m.textContent = on ? s.secret || '' : dot; if (n) n.hidden = !on; }), ib('pencil', 'Edit', () => editSecret(s)))); }))];
  },
};

// ---- projects, posts ----
const resume = s => `cd "${s.cwd}"; claude --resume ${s.id}`;
function folder(f) {
  const s = f.sessions[0], p = D.projects.find(x => x.folders?.includes(f.cwd)), sel = h('select', 'pick', [['', 'Not in a project'], ...projects(), ['+', 'New project...']].map(([v, t]) => { const o = h('option', '', t); o.value = v; return o; }));
  sel.value = p?.id || ''; sel.ariaLabel = 'Project for ' + f.name;
  sel.onchange = () => { if (sel.value === '+') return editProject({ name: f.name, folders: [f.cwd] }); const to = sel.value; change(d => d.projects.forEach(x => { x.folders = (x.folders || []).filter(y => y !== f.cwd); if (x.id === to) x.folders.push(f.cwd); })); };
  const cut = f.cwd.lastIndexOf(f.name), branch = x => x.branch && x.branch !== 'HEAD' ? x.branch : '';
  return h('div', 'folder', h('div', 'row', h('div', 'g name', h('span', 'm', f.cwd.slice(0, cut)), f.cwd.slice(cut)), badge(f), sel),
    f.sessions.filter((x, i) => !i || x.live).map(x => h('div', 'last', x.title && full(h('b', '', x.title), 'Where you left off'), !/^(main|master|)$/.test(branch(x)) && h('span', 'm', ' branch ' + branch(x)), full(h('div', 'prompt', x.prompt ? `\u201c${x.prompt}\u201d` : 'No message yet'), 'Where you left off' + (branch(x) && ', branch ' + branch(x))),
      x.agents.length > 0 && h('div', 'm', 'Agents: ' + x.agents.join(', ')), btn('lk', () => copy(resume(x), 'Copied. Paste it in PowerShell to continue.'), 'Copy continue command'))));
}
const tick = (p, n, y) => change(d => {
  d.posts[p.id] = { ...d.posts[p.id], [n]: y }; const all = d.settings.platforms.every(x => d.posts[p.id][x]);
  d.tasks.filter(t => t.post === p.id && t.col < 3).forEach(t => { if (all && t.col < 2) { t.col = 2; t.doneOn = today(); } else if (!all && t.col === 2) { t.col = 0; t.doneOn = ''; } });
});
const launch = (how, p) => api(`${how}/${p.id}`, 'POST').then(() => toast(how === 'open' ? 'Opening the file' : 'Opening the folder')).catch(e => toast(e.message));
function play(p) { const g = $('dialog'); g.className = 'big'; const v = p.kind === 'image' ? Object.assign(new Image(), { src: '/media/' + p.id, alt: p.name }) : Object.assign(h('video'), { src: '/media/' + p.id, controls: true, autoplay: true }); v.className = 'view'; const m = h('p', 'err'); v.onerror = () => { m.textContent = 'The browser can\'t play this type. Use Open instead.'; }; g.replaceChildren(h('h2', 'name', p.name), v, m, h('div', 'row', btn('btn', () => launch('open', p), 'Open'), btn('btn', () => launch('reveal', p), 'Show in folder'), btn('btn go', () => g.close(), 'Close'))); g.showModal(); }
let clip = 0, copied = false;
const copy = (t, m) => { clearTimeout(clip); clip = 0; copied = false; return navigator.clipboard.writeText(t).then(() => { toast(m); return true; }, () => toast('Could not copy')); };
function gcal(d, s) {
  const c = x => x.replaceAll('-', ''), q = new URLSearchParams({ action: 'TEMPLATE', text: d.title });
  if (d.time) { const a = new Date(`${s}T${d.time}`), f = x => x.toISOString().replace(/[-:]|\.\d+/g, ''); q.set('dates', `${f(a)}/${f(new Date(+a + 36e5))}`); } else q.set('dates', `${c(s)}/${c(add(s, 1))}`);
  const r = { day: 'DAILY', week: 'WEEKLY', month: 'MONTHLY', year: 'YEARLY' }[d.repeat]; if (r) q.set('recur', 'RRULE:FREQ=' + r);
  return 'https://calendar.google.com/calendar/render?' + q;
}

// ---- locked tab ----
// Once it is locked, a deleted login can no longer be brought back.
function shut() { open = null; gone?.remove(); gone = null; clearTimeout(lockTimer); }
function lock() { shut(); if ($('dialog').open && view === 'Locked') $('dialog').close(); render(); }
function touch() { if (!open) return; clearTimeout(lockTimer); lockTimer = setTimeout(lock, 3e5); }
['pointerdown', 'keydown'].forEach(e => addEventListener(e, touch));
// The change is always made on the newest saved copy, so two Kaha tabs can't undo each other. Gives back a message when it can't.
async function saveVault(f, k) {
  await sync(); if (!open && (!k || D.vault)) return 'It is locked. Close this, unlock it and try again.';
  const was = open, old = D.vault?.ct, lock = k || open.lock, items = f(open?.items || []), sealed = await vault.seal(lock, items);
  open = { lock, items, ct: sealed.ct }; touch();
  await change(d => {
    if (d.vault?.ct === old) d.vault = sealed;
    else if (d.vault?.ct !== sealed.ct) { open = was; setTimeout(async () => { const bad = await saveVault(f, k); if (bad) toast('Not saved: ' + bad); }); }
  });
}
function setMaster(had) {
  ask(had ? 'Change master password' : 'Set a master password', [['a', 'Master password, 12 characters or more', '', 'password'], ['b', 'Type it again', '', 'password']], async v => {
    if (v.a.length < 12) return 'Use at least 12 characters. A few random words work well.'; if (v.a !== v.b) return 'The two don\'t match.';
    const bad = await saveVault(x => x, await vault.create(v.a)); if (bad) return bad; toast('Saved. Write it on paper and keep it somewhere safe.');
  });
}
function editSecret(s) {
  const key = s?.id || id(), i = ask(s ? 'Edit' : 'Add to Locked', [['name', 'Name', s?.name], ['user', 'Username or email', s?.user], ['secret', 'Password', s?.secret, 'password'], ['note', 'Notes or details', s?.note, 'area']], async v => {
    if (!v.name) return 'Give it a name.';
    return saveVault(l => l.some(x => x.id === key) ? l.map(x => x.id === key ? { ...x, ...v } : x) : [...l, { id: key, ...v }]);
  }, s && (async () => {
    let was; const bad = await saveVault(l => { was = l.find(x => x.id === key) || was; return l.filter(x => x.id !== key); }); if (bad) return toast('Not saved: ' + bad);
    gone = toast('Deleted', 'Undo', async () => { const no = await saveVault(l => l.some(x => x.id === key) ? l : [...l, was]); if (no) toast('Not saved: ' + no); else render(); });
  }));
  i.secret.parentElement.after(btn('lk', () => { i.secret.value = vault.password(); i.secret.type = 'text'; }, 'Make a strong one'), btn('lk', () => { i.secret.type = i.secret.type === 'text' ? 'password' : 'text'; }, 'Show or hide'), h('p', '', ' '));
}
// A page may only touch the clipboard while its window is in front. Once you go elsewhere to paste, Kaha can't clear it from behind, so it offers to when you come back.
const wipe = () => { clip = 0; return navigator.clipboard.writeText('').then(() => toast('Copied password cleared'), () => { copied = true; }); };
const copySecret = t => copy(t, 'Password copied. Come back here to clear it.').then(ok => { if (ok) clip = setTimeout(wipe, 3e4); });
addEventListener('blur', () => { if (clip) { clearTimeout(clip); clip = 0; copied = true; } });

// ---- shell ----
const task = (title, project, key) => ({ id: key && !D.tasks.some(t => t.id === key) ? key : id(), title, project, col: 0, week: weekOf(today()), doneOn: '' });
function go(v) { if (view === 'Locked' && v !== 'Locked') shut(); past = ''; view = v; opened = Date.now(); render(); scrollTo(0, 0); }
// Kaha starts dark. The light or dark button is remembered under a new name, because the old one was also written without a press.
function dark(on) { document.documentElement.classList.toggle('l', !on); try { localStorage['kaha-look'] = on ? 'd' : 'l'; } catch { /* private window */ } }
function backup() { const a = h('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(D, null, 1)], { type: 'application/json' })); a.download = `kaha-backup-${today()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e3); }
function restore() { const f = h('input'); f.type = 'file'; f.accept = '.json'; f.onchange = async () => { try { const x = JSON.parse(await f.files[0].text()); if (!confirm('This replaces everything in Kaha with the backup. Continue?')) return; const r = await api('data', 'PUT', { ...x, rev: D.rev }, { 'X-Kaha-Restore': '1' }); if (r.status === 409) throw new Error('Kaha changed in another tab. Try again.'); D = r.j; shut(); await load(); toast('Backup restored. What you had before is in .kaha/backups.'); } catch (e) { toast('Could not restore: ' + e.message); } }; f.click(); }
const pickSpare = () => ask('Second backup', [['f', 'Folder path, in Google Drive or on a USB stick for example', D.settings.backup]], async v => {
  const f = v.f.replace(/^["']|["']$/g, ''); if (f) try { spare = (await api('backup', 'POST', { folder: f })).j; } catch (e) { return e.message; }
  await change(d => { d.settings.backup = f; }); toast(f ? 'Copied. Kaha puts a new copy there every day.' : 'Second backup is off');
});
async function settings() {
  const g = $('dialog'), to = D.settings.backup; if (to) spare = (await api('backup').catch(() => ({ j: spare }))).j;
  g.className = ''; g.replaceChildren(h('h2', '', 'Settings'), h('p', 'm', 'Everything is saved on this PC, in the .kaha folder in your user folder.'),
    h('div', 'li', h('div', 'g', h('b', '', 'Second backup'), h('div', 'm name', to || 'Off. All copies are on this PC.'), to && h('div', spare.error ? 'm late' : 'm', spare.error, spare.error && ' ', spare.time ? `Last copy ${ago(spare.time).toLowerCase()}.` : '')), btn('btn', pickSpare, to ? 'Change' : 'Pick folder')),
    h('div', 'row', btn('btn', () => { dark(document.documentElement.classList.contains('l')); g.close(); }, 'Light or dark'), btn('btn', restore, 'Restore'), btn('btn go', backup, 'Download backup'))); if (!g.open) g.showModal();
}

function addBar() {
  const q = h('form', 'add'), x = h('input'), g = h('button', 'go', 'Add'); x.id = 'txt'; x.autocomplete = 'off'; x.placeholder = 'Add anything'; x.ariaLabel = 'What to add';
  const sel = (o, l) => { const e = h('select', '', o.map(([v, t]) => { const k = h('option', '', t); k.value = v; return k; })); e.ariaLabel = l; return e; };
  const k = sel(['Task', 'Date', 'Goal', 'Idea'].map(v => [v, v]), 'Type'), p = sel(projects(), 'Project'), d = h('input'), t = h('input'), r = sel(REPEAT, 'Repeat');
  d.type = 'date'; d.value = today(); d.ariaLabel = 'Date'; t.type = 'time'; t.ariaLabel = 'Time'; k.value = kind;
  const sync = () => { q.classList.toggle('w', kind === 'Date'); [d, t, r].forEach(e => { e.hidden = kind !== 'Date'; }); p.hidden = kind === 'Goal'; }; k.onchange = () => { kind = k.value; sync(); }; sync();
  q.append(x, k, p, d, t, r, g);
  q.onsubmit = e => {
    e.preventDefault(); const s = x.value.trim(); if (!s) return x.focus(); const project = p.value, i = id();
    if (kind === 'Date') { if (!d.value) return d.focus(); if (r.value === 'nepali' && !toBS(d.value)) return toast('Nepali months only work for dates from 2023 to early 2033.'); const n = { id: i, title: s, date: d.value, time: t.value, repeat: r.value, project, done: [] }; view = 'Dates'; change(z => z.dates.push(n)); }
    if (kind === 'Task') { const n = task(s, project); view = 'Week'; change(z => z.tasks.push(n)); }
    if (kind === 'Goal') { const n = { id: i, title: s, steps: [] }; view = 'Goals'; change(z => z.goals.push(n)); }
    if (kind === 'Idea') { view = 'Ideas'; change(z => z.ideas.push({ id: i, text: s, project, state: 'Rough' })); }
    x.value = ''; render(true); $('#txt').focus();
  };
  return q;
}
let bar = null, barKey = '', opened = Date.now();
function render(fresh) {
  if (!D) return; const key = D.projects.map(p => p.id + p.name).join() + today();
  const n = $('nav'), tabs = Object.keys(V).map(t => { const e = btn('', () => go(t), t); e.dataset.t = t; if (t === view) e.ariaCurrent = 'page'; return e; }), set = btn('', settings, 'Settings'); set.id = 'set';
  n.replaceChildren(h('div', 'logo', 'kaha', h('i', '', '?')), ...tabs, set);
  const typed = bar?.querySelector('#txt').value; if (!bar || fresh === true || key !== barKey) { bar = addBar(); barKey = key; if (typed && fresh !== true) bar.querySelector('#txt').value = typed; }
  const title = h('h1', '', view === 'Week' ? show(today(), { weekday: 'long', day: 'numeric', month: 'long' }) : view), had = document.activeElement?.id;
  let body; try { body = V[view]().flat(Infinity).filter(Boolean); } catch (e) { console.error(e); body = [h('p', 'err', 'This tab could not be shown: ' + e.message)]; }
  const m = $('main'); m.dataset.view = view; m.style.setProperty('--ago', opened - Date.now() + 'ms');
  m.replaceChildren(h('div', 'top', title, view !== 'Locked' && bar), ...(note ? [h('p', 'note', note, btn('lk', () => { note = ''; noted = true; render(); }, 'OK'))] : []), ...body); if (had === 'txt') $('#txt').focus();
}
async function load() {
  const [p, d, c, b] = await Promise.all([api('posts'), api('docs'), api('activity'), api('backup').catch(() => ({ j: spare })), sync()]); posts = p.j; docs = d.j; act = c.j; spare = b.j; loaded = true; stale = false; day = today(); render();
}
// An empty Add box is not someone typing: the cursor stays in it after you add something.
const typing = () => { const a = document.activeElement; return ['INPUT', 'SELECT', 'TEXTAREA'].includes(a?.tagName) && (a.id !== 'txt' || !!a.value); };
const busy = () => $('dialog').open || typing() || view === 'Locked' || [...document.querySelectorAll('video')].some(v => !v.paused);
let day = today();
setInterval(async () => {
  try {
    const c = (await api('activity')).j; if (pending.length) await flush();
    const moved = await sync(); stale = stale || moved || day !== today() || JSON.stringify(c) !== JSON.stringify(act); act = c;
    if (stale && !busy()) { stale = false; day = today(); render(); }
  } catch (e) { toast(pending.length ? 'Not saved yet. Start Kaha again and it will save.' : e.message); }
}, 15000);
addEventListener('focus', () => {
  if (!D) return; if (copied) { copied = false; toast('Your password may still be copied.', 'Clear it', wipe); }
  if (pending.length) flush(); if (busy()) sync().then(m => { stale = stale || m; }); else load().catch(() => {});
});
addEventListener('beforeunload', e => { if (pending.length) e.preventDefault(); });
let saved; try { saved = localStorage['kaha-look']; } catch { /* private window */ }
dark(saved !== 'l');
api('data').then(r => { D = r.j; render(); return load(); }).catch(e => { $('main').replaceChildren(h('p', 'err', 'Kaha could not start: ' + e.message)); });
