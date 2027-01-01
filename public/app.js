import ICONS from './icons.js';
import { add, diff, weekOf, show, falls, next, toBS, MONTHS } from './dates.js';
import * as vault from './vault.js';

const COLORS = ['blue', 'orange', 'green', 'pink', 'yellow', 'purple'];
const REPEAT = [['', 'Once'], ['week', 'Every week'], ['month', 'Every month'], ['nepali', 'Every Nepali month'], ['year', 'Every year']];
const COLS = ['To do', 'Doing', 'Done'];
let D, view = 'Week', kind = 'Task', posts = { posts: [], error: '' }, docs = { docs: [], error: '' }, act = { found: true, folders: [] };
let open = null, lockTimer = 0, saving = Promise.resolve();

const $ = s => document.querySelector(s);
const id = () => crypto.randomUUID();
const today = () => new Date().toLocaleDateString('en-CA');
const h = (t, c, ...k) => { const e = document.createElement(t); if (c) e.className = c; e.append(...k.flat(Infinity).filter(x => x != null && x !== false)); return e; };
const ic = n => { const s = document.createElement('span'); s.innerHTML = ICONS[n]; s.firstElementChild.setAttribute('aria-hidden', 'true'); return s.firstElementChild; };
const btn = (c, f, ...k) => { const e = h('button', c, ...k); e.type = 'button'; e.onclick = f; return e; };
const ib = (n, label, f, on) => { const e = btn('ib' + (on ? ' on' : ''), f, ic(n)); e.ariaLabel = e.title = label; return e; };
const proj = i => D.projects.find(p => p.id === i) || D.projects[0] || { name: 'No project', color: 'pink' };
const paint = (e, c) => { const k = COLORS.includes(c) ? c : 'pink'; e.style.background = `var(--${k}b)`; e.style.color = `var(--${k})`; return e; };
const tag = i => paint(h('span', 'tag', proj(i).name), proj(i).color);
const time = t => t ? new Date('2000-01-01T' + t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : '';
const hd = (t, x) => h('div', 'hd', h('h2', '', t), h('span', 'm', x ?? ''));
const empty = t => h('p', 'empty', t);
let tt; const toast = t => { $('#toast').textContent = t; clearTimeout(tt); tt = setTimeout(() => $('#toast').textContent = '', 4000); };
const ago = t => { const m = Math.round((Date.now() - t) / 6e4); if (m < 60) return m < 2 ? 'Just now' : m + ' min ago'; const d = diff(new Date(t).toLocaleDateString('en-CA'), today()); return d === 0 ? Math.round(m / 60) + 'h ago' : d === 1 ? 'Yesterday' : d + ' days ago'; };

async function api(path, method = 'GET', body) {
  const r = await fetch('/api/' + path, { method, headers: { 'X-Kaha': '1' }, body: body && JSON.stringify(body) });
  const j = await r.json(); if (!r.ok && r.status !== 409) throw new Error(j.error); return { status: r.status, j };
}
// Apply a change, show it, save it. If another tab saved first, redo the change on the newer data.
const pending = [];
function change(f) {
  f(D); pending.push(f); render();
  saving = saving.then(async () => {
    for (let i = 0; i < 4 && pending.length; i++) {
      const sent = pending.length, r = await api('data', 'PUT', D);
      if (r.status === 200) { D.rev = r.j.rev; pending.splice(0, sent); return; }
      D = r.j; pending.forEach(g => g(D));
    }
    if (pending.length) throw new Error('another Kaha tab keeps changing things. Close it and try again.');
  }).then(() => render()).catch(e => toast('Not saved: ' + e.message));
  return saving;
}
const find = (list, i) => D[list].find(x => x.id === i);
const edit = (list, i, f) => change(d => { const x = d[list].find(y => y.id === i); if (x) f(x, d); });
const remove = (list, i) => change(d => { d[list] = d[list].filter(x => x.id !== i); });

// ---- dialog ----
function ask(title, fields, save, del, label = 'Save') {
  const g = $('dialog'), f = h('form'), err = h('p', 'err'), inp = {}; err.setAttribute('role', 'alert'); g.className = '';
  f.append(h('h2', '', title), ...fields.map(([k, name, val, type]) => {
    let e;
    if (Array.isArray(type)) { e = h('select', '', type.map(([v, t]) => { const o = h('option', '', t); o.value = v; return o; })); e.value = val ?? ''; }
    else if (type === 'area') { e = h('textarea'); e.value = val ?? ''; } else { e = h('input'); e.type = type || 'text'; e.value = val ?? ''; e.autocomplete = type === 'password' ? 'new-password' : 'off'; }
    inp[k] = e; return h('label', 'fl', name, e);
  }), err, h('div', 'row', del && btn('btn bad', () => { if (confirm('Delete this? It cannot be undone.')) { g.close(); del(); } }, 'Delete'), btn('btn', () => g.close(), 'Cancel'), h('button', 'btn go', label)));
  f.onsubmit = async e => { e.preventDefault(); const v = Object.fromEntries(Object.entries(inp).map(([k, x]) => [k, x.type === 'password' || x.tagName === 'TEXTAREA' ? x.value : x.value.trim()])); const bad = await save(v, inp); if (bad) err.textContent = bad; else g.close(); };
  g.replaceChildren(f); g.showModal(); return inp;
}
$('dialog').onclose = () => { $('dialog').replaceChildren(); render(); };
const projects = () => D.projects.map(p => [p.id, p.name]);

const editTask = t => ask('Edit task', [['title', 'Task', t.title], ['project', 'Project', t.project, projects()]], v => { if (!v.title) return 'Write the task first.'; edit('tasks', t.id, x => Object.assign(x, v)); }, () => remove('tasks', t.id));
const editIdea = x => ask('Edit idea', [['text', 'Idea', x.text, 'area'], ['project', 'Project', x.project, projects()], ['state', 'How is it?', x.state, ['Rough', 'Good', 'Dropped'].map(s => [s, s])]], v => { if (!v.text.trim()) return 'Write the idea first.'; edit('ideas', x.id, y => Object.assign(y, v)); }, () => remove('ideas', x.id));
function editDate(d) {
  const isNew = !d.id;
  ask(isNew ? 'Add a date' : 'Edit date', [['title', 'What', d.title], ['date', 'Date', d.date, 'date'], ['time', 'Time (optional)', d.time, 'time'], ['repeat', 'Repeat', d.repeat, REPEAT], ['project', 'Project', d.project, projects()]], v => {
    if (!v.title || !v.date) return 'It needs a name and a date.';
    if (v.repeat === 'nepali' && !toBS(v.date)) return 'Nepali months only work for dates from 2023 to early 2033.';
    if (isNew) { const n = { id: id(), ...v, done: [] }; change(x => x.dates.push(n)); toast('Added to Dates'); } else edit('dates', d.id, x => Object.assign(x, v));
  }, isNew ? null : () => remove('dates', d.id));
}
const editGoal = g => ask('Edit goal', [['title', 'Goal', g.title], ['steps', 'Steps, one on each line', g.steps.map(s => s.t).join('\n'), 'area']], v => {
  if (!v.title) return 'Write the goal first.';
  edit('goals', g.id, x => { const old = new Map(x.steps.map(s => [s.t, s.done])); x.title = v.title; x.steps = v.steps.split('\n').map(s => s.trim()).filter(Boolean).map(t => ({ t, done: !!old.get(t) })); });
}, () => remove('goals', g.id));
function editProject(p = {}) {
  ask(p.id ? 'Edit project' : 'New project', [['name', 'Name', p.name], ['color', 'Colour', p.color || COLORS[D.projects.length % 6], COLORS.map(c => [c, c[0].toUpperCase() + c.slice(1)])], ['next', 'Next step', p.next]], v => {
    if (!v.name) return 'Give it a name.';
    if (p.id) edit('projects', p.id, x => Object.assign(x, v)); else { const n = { id: id(), folders: p.folders || [], ...v }; change(d => d.projects.push(n)); }
  }, p.id && D.projects.length > 1 ? () => change(d => { d.projects = d.projects.filter(x => x.id !== p.id); const to = d.projects[0].id; for (const l of ['tasks', 'dates', 'ideas']) d[l].forEach(x => { if (x.project === p.id) x.project = to; }); }) : null);
}
const pickFolder = (key, title) => ask(title, [['f', 'Folder path on this PC', D.settings[key]]], async v => { await change(d => { d.settings[key] = v.f.replace(/^["']|["']$/g, ''); }); await load(); });
const pickPlatforms = () => ask('Platforms', [['p', 'One on each line', D.settings.platforms.join('\n'), 'area']], v => { const l = [...new Set(v.p.split('\n').map(s => s.trim()).filter(Boolean))]; if (!l.length) return 'Keep at least one.'; change(d => { d.settings.platforms = l; }); });

// ---- sprint ----
const late = t => diff(t.week, weekOf(today())) / 7;
const board = () => { const w = weekOf(today()); return D.tasks.filter(t => t.col < 2 ? true : t.col === 2 && weekOf(t.doneOn || t.week) === w); };
const move = (i, c) => edit('tasks', i, t => { t.col = c; t.doneOn = c === 2 ? today() : ''; });
function card(t) {
  const isToday = D.today.date === today() && D.today.task === t.id, n = late(t);
  const e = h('div', 'card' + (t.col === 2 ? ' done' : ''), btn('t', () => editTask(t), t.title), h('div', 'r', h('span', '', tag(t.project), n > 0 && t.col < 2 && h('span', 'm', ` Carried over${n > 1 ? ' ' + n + ' weeks' : ''}`)),
    h('span', 'acts', t.col < 2 && ib('star', isToday ? 'Remove as today\'s main task' : 'Make it today\'s main task', () => change(d => { d.today = { date: today(), task: isToday ? '' : t.id }; }), isToday),
      ib(t.col === 2 ? 'undo-2' : 'arrow-right', t.col === 2 ? 'Move back to To do' : 'Move to ' + COLS[t.col + 1], () => move(t.id, (t.col + 1) % 3)))));
  e.draggable = true; e.ondragstart = x => x.dataTransfer.setData('text/plain', t.id); return e;
}
const drop = (e, f) => { e.ondragover = x => { x.preventDefault(); e.classList.add('over'); }; e.ondragleave = () => e.classList.remove('over'); e.ondrop = x => { x.preventDefault(); e.classList.remove('over'); const t = find('tasks', x.dataTransfer.getData('text/plain')); if (t) f(t); }; return e; };
function goal(g) {
  const n = g.steps.filter(s => s.done).length, nx = g.steps.find(s => !s.done), i = h('i'); i.style.width = (g.steps.length ? n / g.steps.length * 100 : 0) + '%';
  return h('div', 'goal', h('div', 'r', h('b', '', g.title), ib('pencil', 'Edit goal', () => editGoal(g))), h('div', 'bar', i),
    h('div', 'r', h('span', 'm', g.steps.length ? `${n} of ${g.steps.length} steps` : 'No steps yet'), nx ? btn('lk', () => edit('goals', g.id, x => { const s = x.steps.find(y => !y.done); if (s) s.done = true; }), 'Step done') : !g.steps.length && btn('lk', () => editGoal(g), 'Add steps')), nx ? h('div', 'm', 'Next: ' + nx.t) : g.steps.length > 0 && h('div', 'm', 'All done'));
}
const left = p => D.settings.platforms.filter(n => !D.posts[p.id]?.[n]);
const badge = f => f.live ? h('span', 'tag', f.sessions.reduce((n, s) => n + s.agentCount, 0) ? f.sessions.reduce((n, s) => n + s.agentCount, 0) + ' agents working' : 'Working now') : h('span', 'm', ago(f.time));
const shade = e => { if (e.className === 'tag') { e.style.background = 'var(--yesb)'; e.style.color = 'var(--yes)'; } return e; };
const fname = f => D.projects.find(p => p.folders?.includes(f.cwd))?.name || f.name;

const V = {
  Week() {
    const now = today(), w = weekOf(now), week = h('div', 'week'), list = board(), main = D.today.date === now && list.find(t => t.id === D.today.task);
    for (let i = 0; i < 7; i++) {
      const s = add(w, i), t = s === now, b = toBS(s);
      const e = h('div', 'day' + (t ? ' t' : ''), h('div', 'm', t ? 'Today' : show(s, { weekday: 'short' }), b && ` · ${b.d} ${MONTHS[b.m].slice(0, 3)}`), h('div', 'n', +s.slice(8)),
        t && (main ? btn('focus', () => editTask(main), main.title) : h('div', 'm', 'Drop one task here')),
        D.dates.filter(d => falls(d, s) && !(d.done || []).includes(s)).sort((a, z) => (a.time || '').localeCompare(z.time || '')).map(d => paint(btn('ev', () => editDate(d), d.title, d.time && h('small', '', time(d.time))), proj(d.project).color)));
      week.append(t ? drop(e, x => change(d => { d.today = { date: now, task: x.id }; const y = d.tasks.find(z => z.id === x.id); if (y?.col === 2) { y.col = 0; y.doneOn = ''; } })) : e);
    }
    const stuck = D.tasks.filter(t => t.col < 2 && late(t) >= 3), fri = new Date(now + 'T12:00').getDay() === 5, carried = list.filter(t => t.col < 2 && late(t) > 0).length, todo = posts.posts.filter(p => left(p).length);
    return [(fri || stuck.length > 0) && h('div', 'note', h('span', '', stuck.length ? `${stuck.length} ${stuck.length > 1 ? 'tasks have' : 'task has'} been waiting 3 weeks or more.` : 'It\'s Friday. Look back at the week before the new one starts.'), btn('btn go', () => go('Review'), 'Open review')), week,
      h('div', 'split', h('div', '', hd('This week', `${list.filter(t => t.col < 2).length} open${carried ? `, ${carried} carried over` : ''}`),
        h('div', 'cols', COLS.map((n, i) => { const l = list.filter(t => t.col === i); return drop(h('div', 'col', hd(n, l.length), l.map(card), !l.length && !i && empty('Add your first task in the box at the top.')), t => move(t.id, i)); })),
        h('div', 'cols lo', h('div', '', hd('Last worked on'), act.folders.slice(0, 3).map(f => h('div', 'li', h('div', 'g', h('b', '', fname(f)), h('div', 'm', (f.sessions[0].title || f.sessions[0].prompt).slice(0, 90))), shade(badge(f)))), !act.folders.length && empty('Your Claude Code projects show up here.')),
          h('div', '', hd('Still to post', todo.length || ''), todo.slice(0, 3).map(p => h('div', 'li', h('div', 'g', h('b', 'name', p.name), h('div', 'm', left(p).join(', ') + ' left')), ib('arrow-right', 'Go to Posts', () => go('Posts')))), !todo.length && empty(D.settings.folder ? 'Everything is posted.' : 'Pick your posts folder in the Posts tab.')))),
        h('div', '', hd('Goals'), D.goals.map(goal), !D.goals.length && empty('Pick Goal in the top box to add one.')))];
  },
  Projects() {
    return [h('div', 'row', btn('btn', () => editProject(), 'New project')), !act.found && empty('No Claude Code logs were found on this PC yet.'),
      D.projects.map(p => { const fs = act.folders.filter(f => p.folders?.includes(f.cwd)); return h('div', 'proj', h('div', 'r', h('span', 'row', tag(p.id), h('span', 'm', p.next ? 'Next: ' + p.next : 'No next step')), ib('pencil', 'Edit project', () => editProject(p))), fs.map(folder)); }),
      act.folders.some(f => !D.projects.some(p => p.folders?.includes(f.cwd))) && h('div', 'proj', hd('Not in a project yet'), act.folders.filter(f => !D.projects.some(p => p.folders?.includes(f.cwd))).map(folder))];
  },
  Ideas() { return [h('div', 'cols', ['Rough', 'Good', 'Dropped'].map(n => { const l = D.ideas.filter(x => x.state === n); return h('div', 'col', hd(n, l.length), l.map(x => h('div', 'card', btn('t', () => editIdea(x), x.text), h('div', 'r', tag(x.project), n === 'Good' ? btn('lk', () => { change(d => { d.ideas = d.ideas.filter(y => y.id !== x.id); d.tasks.push(task(x.text, x.project, x.id)); }); go('Week'); }, 'Do this week') : n === 'Rough' && btn('lk', () => edit('ideas', x.id, y => { y.state = 'Good'; }), 'Mark good')))), !l.length && n === 'Rough' && empty('Pick Idea in the top box and write it down, however rough.')); }))]; },
  Posts() {
    const bar = h('div', 'note', h('span', 'm name', D.settings.folder || 'No folder picked yet'), h('span', 'row', btn('btn' + (D.settings.folder ? '' : ' go'), () => pickFolder('folder', 'Posts folder'), D.settings.folder ? 'Change folder' : 'Pick folder'), btn('btn', pickPlatforms, 'Platforms'), D.settings.folder && btn('btn', load, 'Check again')));
    const l = [...posts.posts].sort((a, b) => (left(b).length > 0) - (left(a).length > 0) || b.time - a.time);
    return [bar, posts.error && h('p', 'err', posts.error), D.settings.folder && !posts.error && !l.length && empty('No videos or images in this folder yet.'), h('div', 'grid', l.map(p => {
      const th = btn('th', () => play(p), p.kind === 'image' ? Object.assign(new Image(), { src: '/media/' + p.id, alt: '', loading: 'lazy' }) : Object.assign(h('video'), { src: '/media/' + p.id + '#t=0.5', preload: 'metadata', muted: true })); th.ariaLabel = 'View ' + p.name; paint(th, 'blue');
      const has = D.tasks.some(t => t.post === p.id && t.col < 2);
      return h('div', '', th, h('b', 'name', p.name), p.sub && h('div', 'm name', p.sub), h('div', 'pl', D.settings.platforms.map(n => { const y = !!D.posts[p.id]?.[n], e = btn('', () => tick(p, n, !y), n + (y ? ' yes' : ' no')); e.ariaPressed = y; return e; })),
        btn('lk', () => launch('open', p), 'Open'), btn('lk', () => launch('reveal', p), 'Show in folder'), left(p).length > 0 && !has && btn('lk', () => change(d => d.tasks.push({ ...task(`Post ${p.name} everywhere`, d.projects[0].id, 't' + p.id + Date.now()), post: p.id })), 'Do this week'));
    }))];
  },
  Documents() {
    return [h('div', 'note', h('span', 'm name', D.settings.docs || 'Pick the folder where you keep your documents. They stay where they are.'), h('span', 'row', btn('btn' + (D.settings.docs ? '' : ' go'), () => pickFolder('docs', 'Documents folder'), D.settings.docs ? 'Change folder' : 'Pick folder'), D.settings.docs && btn('btn', load, 'Check again'))), docs.error && h('p', 'err', docs.error), D.settings.docs && !docs.error && !docs.docs.length && empty('No documents in this folder yet.'),
      docs.docs.map(p => h('div', 'li', paint(h('div', 'dt', p.kind), 'blue'), h('div', 'g', h('b', 'name', p.name), h('div', 'm name', [p.sub, ago(p.time)].filter(Boolean).join(', '))), h('span', '', btn('lk', () => launch('open', p), 'Open'), btn('lk', () => launch('reveal', p), 'Show in folder'), btn('lk', () => editDate({ title: p.name.replace(/\.\w+$/, '') + ' expires', date: '', project: D.projects[0].id }), 'Add expiry date'))))];
  },
  Dates() {
    const now = today(), l = D.dates.map(d => [d, next(d, now)]).filter(x => x[1]).sort((a, b) => (a[1] + (a[0].time || '')).localeCompare(b[1] + (b[0].time || '')));
    return [!l.length && empty('Nothing coming up. Pick Date in the top box to add a visit, a bill or your salary day.'), l.map(([d, s]) => {
      const b = toBS(s), n = diff(now, s);
      const row = h('div', 'li', paint(h('div', 'dt', h('strong', '', +s.slice(8)), show(s, { month: 'short' })), proj(d.project).color), h('div', 'g', h('b', '', d.title), h('div', 'm', h('span', n < 0 ? 'late' : '', n < 0 ? 'Late' : n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : `In ${n} days`), [show(s, { weekday: 'long' }), time(d.time), b && `${b.d} ${MONTHS[b.m]}`, d.repeat && REPEAT.find(r => r[0] === d.repeat)?.[1]].filter(Boolean).map(x => ', ' + x))),
        ib('calendar-plus', 'Add to Google Calendar', () => window.open(gcal(d, s), '_blank', 'noopener')), ib('pencil', 'Edit', () => editDate(d)), ib('check', 'Done', () => edit('dates', d.id, x => { x.done = [...(x.done || []), s].slice(-60); })));
      return row;
    })];
  },
  Goals() { return [D.goals.map(goal), !D.goals.length && empty('Pick Goal in the top box to add one. Small steps work best.')]; },
  Review() {
    const w = weekOf(today()), done = D.tasks.filter(t => t.col === 2 && weekOf(t.doneOn || t.week) === w), opn = D.tasks.filter(t => t.col < 2).sort((a, b) => late(b) - late(a));
    return [hd('Done this week', done.length), done.map(t => h('div', 'li', h('div', 'g', h('b', '', t.title)), tag(t.project))), !done.length && empty('Nothing finished yet this week.'), h('br'), hd('Still open', opn.length),
      opn.map(t => h('div', 'li', h('div', 'g', h('b', '', t.title), h('div', late(t) >= 3 ? 'late' : 'm', late(t) >= 3 ? `Waiting ${late(t)} weeks. Do it or drop it.` : late(t) ? `Carried over ${late(t)} ${late(t) > 1 ? 'weeks' : 'week'}` : 'From this week')), tag(t.project), late(t) >= 3 && btn('btn', () => edit('tasks', t.id, x => { x.week = weekOf(today()); }), 'I\'ll do it'), btn('btn bad', () => edit('tasks', t.id, x => { x.col = 3; }), 'Drop'))), !opn.length && empty('Nothing left open.')];
  },
  Locked() {
    if (!D.vault) return [empty('A locked place for passwords and personal details. It is encrypted with one master password that only you know. If you forget it, nobody can open it again, not even me.'), btn('btn go', () => setMaster(false), 'Set a master password')];
    if (!open) { const f = h('form', 'row'), i = h('input', 'box'), e = h('p', 'err'); i.type = 'password'; i.id = 'master'; i.ariaLabel = 'Master password'; i.placeholder = 'Master password'; i.style.maxWidth = '300px'; i.style.marginTop = 0; e.setAttribute('role', 'alert');
      f.append(i, h('button', 'btn go', 'Unlock')); f.onsubmit = async x => { x.preventDefault(); e.textContent = 'Opening...'; try { open = await vault.unlock(i.value, D.vault); touch(); render(); } catch { e.textContent = 'That master password is not right.'; i.select(); } }; return [f, e]; }
    return [h('div', 'note', h('span', 'm', 'Locks by itself after 5 minutes without use.'), h('span', 'row', btn('btn go', () => editSecret(), 'Add to Locked'), btn('btn', () => setMaster(true), 'Change master password'), btn('btn', lock, 'Lock now'))), !open.items.length && empty('Nothing here yet. Add a login, or a note with your details.'),
      [...open.items].sort((a, b) => a.name.localeCompare(b.name)).map(s => { const m = h('div', 'm name', [s.user, s.secret && '••••••••'].filter(Boolean).join(', ')), n = s.note && h('div', 'm name', s.note); if (n) { n.style.whiteSpace = 'pre-wrap'; n.hidden = true; } return h('div', 'li', h('div', 'g', h('b', '', s.name), m, n), ib('eye', 'Show or hide', () => { touch(); const on = m.dataset.on = m.dataset.on ? '' : '1'; m.textContent = [s.user, s.secret && (on ? s.secret : '••••••••')].filter(Boolean).join(', '); if (n) n.hidden = !on; }), s.user && btn('lk', () => copy(s.user, 'Username copied'), 'Copy user'), s.secret && btn('lk', () => copySecret(s.secret), 'Copy password'), ib('pencil', 'Edit', () => editSecret(s))); })];
  },
};
const ICON = { Week: 'layout-dashboard', Projects: 'bot', Ideas: 'lightbulb', Posts: 'clapperboard', Documents: 'file-text', Dates: 'calendar-days', Goals: 'target', Review: 'list-checks', Locked: 'lock' };

// ---- projects, posts ----
const resume = s => `cd "${s.cwd}"; claude --resume ${s.id}`;
function folder(f) {
  const s = f.sessions[0], p = D.projects.find(x => x.folders?.includes(f.cwd)), sel = h('select', 'box', [['', 'Not in a project'], ...projects(), ['+', 'New project...']].map(([v, t]) => { const o = h('option', '', t); o.value = v; return o; }));
  sel.value = p?.id || ''; sel.ariaLabel = 'Project for ' + f.name; sel.style.cssText = 'width:auto;margin:0';
  sel.onchange = () => { if (sel.value === '+') return editProject({ name: f.name, folders: [f.cwd] }); const to = sel.value; change(d => d.projects.forEach(x => { x.folders = (x.folders || []).filter(y => y !== f.cwd); if (x.id === to) x.folders.push(f.cwd); })); };
  return h('div', '', h('div', 'li', h('div', 'g', h('b', '', f.name), h('div', 'm name', f.cwd)), shade(badge(f)), sel), f.sessions.filter((x, i) => !i || x.live).map(x => h('div', '', h('div', 'm', x.title ? 'Where you left off: ' + x.title : 'Where you left off', x.branch && x.branch !== 'HEAD' ? ', branch ' + x.branch : ''), h('div', 'prompt', x.prompt || 'No message yet'), x.agents.length > 0 && h('div', 'm', 'Agents: ' + x.agents.join(', ')), btn('lk', () => copy(resume(x), 'Copied. Paste it in PowerShell to continue.'), 'Copy continue command'))));
}
const tick = (p, n, y) => change(d => {
  d.posts[p.id] = { ...d.posts[p.id], [n]: y }; const all = d.settings.platforms.every(x => d.posts[p.id][x]);
  d.tasks.filter(t => t.post === p.id && t.col < 3).forEach(t => { if (all && t.col < 2) { t.col = 2; t.doneOn = today(); } else if (!all && t.col === 2) { t.col = 0; t.doneOn = ''; } });
});
const launch = (how, p) => api(`${how}/${p.id}`, 'POST').then(() => toast(how === 'open' ? 'Opening the file' : 'Opening the folder')).catch(e => toast(e.message));
function play(p) { const g = $('dialog'); g.className = 'big'; const v = p.kind === 'image' ? Object.assign(new Image(), { src: '/media/' + p.id, alt: p.name }) : Object.assign(h('video'), { src: '/media/' + p.id, controls: true, autoplay: true }); v.className = 'view'; const m = h('p', 'err'); v.onerror = () => { m.textContent = 'The browser can\'t play this type. Use Open instead.'; }; g.replaceChildren(h('h2', 'name', p.name), v, m, h('div', 'row', btn('btn', () => launch('open', p), 'Open'), btn('btn', () => launch('reveal', p), 'Show in folder'), btn('btn go', () => g.close(), 'Close'))); g.showModal(); }
const copy = (t, m) => navigator.clipboard.writeText(t).then(() => toast(m), () => toast('Could not copy'));
function gcal(d, s) {
  const c = x => x.replaceAll('-', ''), q = new URLSearchParams({ action: 'TEMPLATE', text: d.title });
  if (d.time) { const a = new Date(`${s}T${d.time}`), f = x => x.toISOString().replace(/[-:]|\.\d+/g, ''); q.set('dates', `${f(a)}/${f(new Date(+a + 36e5))}`); } else q.set('dates', `${c(s)}/${c(add(s, 1))}`);
  const r = { week: 'WEEKLY', month: 'MONTHLY', year: 'YEARLY' }[d.repeat]; if (r) q.set('recur', 'RRULE:FREQ=' + r);
  return 'https://calendar.google.com/calendar/render?' + q;
}

// ---- locked tab ----
function lock() { open = null; clearTimeout(lockTimer); if ($('dialog').open && view === 'Locked') $('dialog').close(); render(); }
function touch() { if (!open) return; clearTimeout(lockTimer); lockTimer = setTimeout(lock, 3e5); }
['pointerdown', 'keydown'].forEach(e => addEventListener(e, touch));
async function saveVault(items, k = open.lock) { const sealed = await vault.seal(k, items); open = { lock: k, items }; touch(); await change(d => { d.vault = sealed; }); }
function setMaster(had) {
  ask(had ? 'Change master password' : 'Set a master password', [['a', 'Master password, 12 characters or more', '', 'password'], ['b', 'Type it again', '', 'password']], async v => {
    if (v.a.length < 12) return 'Use at least 12 characters. A few random words work well.'; if (v.a !== v.b) return 'The two don\'t match.';
    if (had && !open) return 'It locked. Unlock it and try again.';
    await saveVault(had ? open.items : [], await vault.create(v.a)); toast('Saved. Write it on paper and keep it somewhere safe.');
  });
}
function editSecret(s) {
  const i = ask(s ? 'Edit' : 'Add to Locked', [['name', 'Name', s?.name], ['user', 'Username or email', s?.user], ['secret', 'Password', s?.secret, 'password'], ['note', 'Notes or details', s?.note, 'area']], async v => {
    if (!v.name) return 'Give it a name.'; if (!open) return 'It locked. Unlock it and try again.';
    await saveVault(s ? open.items.map(x => x.id === s.id ? { ...x, ...v } : x) : [...open.items, { id: id(), ...v }]);
  }, s && (() => open && saveVault(open.items.filter(x => x.id !== s.id))));
  i.secret.parentElement.after(btn('lk', () => { i.secret.value = vault.password(); i.secret.type = 'text'; }, 'Make a strong one'), btn('lk', () => { i.secret.type = i.secret.type === 'text' ? 'password' : 'text'; }, 'Show or hide'), h('p', '', ' '));
}
const copySecret = t => copy(t, 'Password copied. It clears in 30 seconds.').then(() => setTimeout(() => navigator.clipboard.writeText('').catch(() => {}), 3e4));

// ---- shell ----
const task = (title, project, key) => ({ id: key && !D.tasks.some(t => t.id === key) ? key : id(), title, project, col: 0, week: weekOf(today()), doneOn: '' });
function go(v) { if (view === 'Locked' && v !== 'Locked') { open = null; clearTimeout(lockTimer); } view = v; render(); scrollTo(0, 0); }
function dark(on) { document.documentElement.classList.toggle('d', on); try { localStorage.kaha = on ? 'd' : 'l'; } catch { /* private window */ } }
function backup() { const a = h('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(D, null, 1)], { type: 'application/json' })); a.download = `kaha-backup-${today()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e3); }
function restore() { const f = h('input'); f.type = 'file'; f.accept = '.json'; f.onchange = async () => { try { const x = JSON.parse(await f.files[0].text()); if (!confirm('This replaces everything in Kaha with the backup. Continue?')) return; const r = await api('data', 'PUT', { ...x, rev: D.rev }); if (r.status === 409) throw new Error('Kaha changed in another tab. Try again.'); D = r.j; open = null; toast('Backup restored'); await load(); } catch (e) { toast('Could not restore: ' + e.message); } }; f.click(); }
function settings() { const g = $('dialog'); g.className = ''; g.replaceChildren(h('h2', '', 'Settings'), h('p', 'm', 'Everything is saved on this PC, in the .kaha folder in your user folder. Keep a backup somewhere else too.'), h('div', 'row', btn('btn', () => { const on = !document.documentElement.classList.contains('d'); dark(on); g.close(); }, 'Light or dark'), btn('btn', restore, 'Restore'), btn('btn go', backup, 'Download backup'))); g.showModal(); }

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
let bar = null, barKey = '';
function render(fresh) {
  if (!D) return; const key = D.projects.map(p => p.id + p.name).join() + today();
  const a = $('aside'), nav = Object.keys(V).map(n => { const e = btn('', () => go(n), ic(ICON[n]), n); if (n === view) e.ariaCurrent = 'page'; return e; }), set = btn('', settings, ic('settings'), 'Settings'); set.id = 'th';
  const scroll = a.scrollLeft; a.replaceChildren(h('div', 'logo', 'kaha', h('i', '', '?')), ...nav, set); a.scrollLeft = scroll;
  const typed = bar?.querySelector('#txt').value; if (!bar || fresh === true || key !== barKey) { bar = addBar(); barKey = key; if (typed && fresh !== true) bar.querySelector('#txt').value = typed; }
  const title = h('h1', '', view === 'Week' ? show(today(), { weekday: 'long', day: 'numeric', month: 'long' }) : view), had = document.activeElement?.id;
  let body; try { body = V[view]().flat(Infinity).filter(Boolean); } catch (e) { console.error(e); body = [h('p', 'err', 'This tab could not be shown: ' + e.message)]; }
  $('main').replaceChildren(h('div', 'top', title, view !== 'Locked' && bar), ...body); if (had === 'txt') $('#txt').focus();
}
async function load() {
  const [p, d, c] = await Promise.all([api('posts'), api('docs'), api('activity')]); posts = p.j; docs = d.j; act = c.j; render();
}
const busy = () => $('dialog').open || ['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement?.tagName) || view === 'Locked' || [...document.querySelectorAll('video')].some(v => !v.paused);
let day = today();
setInterval(async () => { try { const c = (await api('activity')).j, same = JSON.stringify(c) === JSON.stringify(act) && day === today(); act = c; if (!same && !busy()) { day = today(); render(); } } catch { toast('Kaha stopped. Start it again on your PC.'); } }, 15000);
addEventListener('focus', () => { if (D && !busy()) load().catch(() => {}); });
let saved; try { saved = localStorage.kaha; } catch { /* private window */ }
dark(saved ? saved === 'd' : matchMedia('(prefers-color-scheme: dark)').matches);
api('data').then(r => { D = r.j; render(); return load(); }).catch(e => { $('main').replaceChildren(h('p', 'err', 'Kaha could not start: ' + e.message)); });
