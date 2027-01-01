// Everything that is not the one thing. Each panel is called up by typing its name.
import { add, show, next, toBS, diff, MONTHS } from './dates.js';
import * as W from './way.js';
import * as vault from './vault.js';
import { S, hooks, $, app, uid, today, time, many, h, btn, lit, api, change, tell, undoable, copy, launch, carryOn, ask } from './core.js';

export const REPEATS = { '': 'Once', day: 'Every day', week: 'Every week', month: 'Every month', nepali: 'Every Nepali month', year: 'Every year' };
const empty = t => h('p', 'empty', t);
const row = (main, sub, ...acts) => h('li', 'row', h('div', 'grow', main, sub && h('p', 'small', sub)), h('div', 'do', ...acts));
const rows = l => h('ul', 'rows', l);
const rs = n => 'Rs. ' + n.toLocaleString('en-IN');
const ago = t => { const m = Math.round((Date.now() - t) / 6e4), d = diff(new Date(t).toLocaleDateString('en-CA'), today()); return m < 2 ? 'just now' : m < 60 ? `${m} min ago` : d === 0 ? `${Math.round(m / 60)} h ago` : d === 1 ? 'yesterday' : `${d} days ago`; };
const remove = (list, x, name) => undoable(`Removed: ${name}.`, d => { d[list] = d[list].filter(y => y.id !== x.id); });
const edit = (list, x, f) => change(d => { const y = d[list].find(z => z.id === x.id); if (y) f(y); });
const folderBar = (key, what, error, more) => [h('p', 'small path', S.D.settings[key] || `Pick the folder where you keep your ${what}. The files stay where they are.`), h('div', 'do', btn('word', () => ask(`Your ${what} folder`, [['f', 'Folder path on this PC', S.D.settings[key]]], async v => { await change(d => { d.settings[key] = v.f.replace(/^["']|["']$/g, ''); }); hooks.load(); }), S.D.settings[key] ? 'Change folder' : 'Pick the folder'), S.D.settings[key] && btn('word', () => hooks.load(), 'Check again'), more), error && h('p', 'err', error)];

function editDate(d) {
  ask(d.id ? 'Edit date' : 'Add a date', [['title', 'What', d.title], ['date', 'Date', d.date, 'date'], ['time', 'Time, if it has one', d.time, 'time'], ['repeat', 'Repeat', d.repeat, Object.entries(REPEATS)]], v => {
    if (!v.title || !v.date) return 'It needs a name and a date.';
    if (v.repeat === 'nepali' && !toBS(v.date)) return 'Nepali months only work for dates from 2023 to early 2033.';
    const id = uid(); d.id ? edit('dates', d, x => Object.assign(x, v)) : undoable('Saved.', x => x.dates.push({ id, ...v, done: [] }));
  });
}
const editGoal = (g = { title: '', steps: [] }) => ask(g.id ? 'Edit goal' : 'New goal', [['title', 'Goal', g.title], ['steps', 'Steps, one on each line', g.steps.map(s => s.t).join('\n'), 'area']], v => {
  if (!v.title) return 'Write the goal first.';
  const old = new Map(g.steps.map(s => [s.t, s.done])), steps = v.steps.split('\n').map(s => s.trim()).filter(Boolean).map(t => ({ t, done: !!old.get(t) })), id = uid();
  g.id ? edit('goals', g, x => Object.assign(x, { title: v.title, steps })) : change(d => d.goals.push({ id, title: v.title, steps }));
});

// Pictures are kept between redraws so they do not blink.
const thumbs = new Map();
function thumb(p) {
  if (!thumbs.has(p.id)) { const e = btn('thumb', () => play(p), p.kind === 'image' ? Object.assign(new Image(), { src: '/media/' + p.id, alt: '', loading: 'lazy' }) : Object.assign(h('video'), { src: `/media/${p.id}#t=0.5`, preload: 'metadata', muted: true })); e.ariaLabel = 'View ' + p.name; thumbs.set(p.id, e); }
  return thumbs.get(p.id);
}
function play(p) {
  const g = $('dialog'), v = p.kind === 'image' ? Object.assign(new Image(), { src: '/media/' + p.id, alt: p.name }) : Object.assign(h('video'), { src: '/media/' + p.id, controls: true, autoplay: true }), m = h('p', 'err');
  v.className = 'view'; v.onerror = () => { m.textContent = 'The browser can’t play this type. Use Open instead.'; };
  g.onclose = () => { g.replaceChildren(); g.className = ''; }; g.className = 'wide'; g.replaceChildren(v, m, h('div', 'do', btn('word first', () => g.close(), 'Close'), btn('word', () => launch('open', p), 'Open'), btn('word', () => launch('reveal', p), 'Show in folder'))); g.showModal();
}
const left = p => S.D.settings.platforms.filter(n => !S.D.posts[p.id]?.[n]);
const tick = (p, n, yes) => change(d => {
  d.posts[p.id] = { ...d.posts[p.id], [n]: yes };
  if (d.settings.platforms.every(x => d.posts[p.id][x])) for (const t of d.tasks) if (t.post === p.id && t.col < 2) d.now?.id === t.id ? W.end(d, Date.now(), 'pugyo') : Object.assign(t, { col: 2, doneOn: W.dayOf(Date.now()) });
});
function gcal(d, s) {
  const q = new URLSearchParams({ action: 'TEMPLATE', text: d.title }), c = x => x.replaceAll('-', '');
  if (d.time) { const a = new Date(`${s}T${d.time}`), f = x => x.toISOString().replace(/[-:]|\.\d+/g, ''); q.set('dates', `${f(a)}/${f(new Date(+a + 36e5))}`); } else q.set('dates', `${c(s)}/${c(add(s, 1))}`);
  const r = { day: 'DAILY', week: 'WEEKLY', month: 'MONTHLY', year: 'YEARLY' }[d.repeat]; if (r) q.set('recur', 'RRULE:FREQ=' + r);
  return 'https://calendar.google.com/calendar/render?' + q;
}

// ---- passwords ----
let clock = 0;
export function lock() { S.vault = null; clearTimeout(clock); }
function touch() { if (!S.vault) return; clearTimeout(clock); clock = setTimeout(() => { lock(); if ($('dialog').open) $('dialog').close(); hooks.paint(); }, 3e5); }
['pointerdown', 'keydown'].forEach(e => app.addEventListener(e, touch));
async function keepVault(items, k = S.vault.lock) { const sealed = await vault.seal(k, items); S.vault = { lock: k, items }; touch(); await change(d => { d.vault = sealed; }); }
const setMaster = had => ask(had ? 'Change master password' : 'Set a master password', [['a', 'Master password, 12 characters or more', '', 'password'], ['b', 'Type it again', '', 'password']], async v => {
  if (v.a.length < 12) return 'Use at least 12 characters. A few random words work well.'; if (v.a !== v.b) return 'The two don’t match.';
  if (had && !S.vault) return 'It locked. Unlock it and try again.';
  await keepVault(had ? S.vault.items : [], await vault.create(v.a)); tell('Saved. Write it on paper and keep it somewhere safe.');
});
function editSecret(s) {
  const i = ask(s ? 'Edit' : 'Add a password or private note', [['name', 'Name', s?.name], ['user', 'Username or email', s?.user], ['secret', 'Password', s?.secret, 'password'], ['note', 'Notes or details', s?.note, 'area']], async v => {
    if (!v.name) return 'Give it a name.'; if (!S.vault) return 'It locked. Unlock it and try again.';
    await keepVault(s ? S.vault.items.map(x => x.id === s.id ? { ...x, ...v } : x) : [...S.vault.items, { id: uid(), ...v }]);
  });
  i.secret.parentElement.after(h('div', 'do', btn('word', () => { i.secret.value = vault.password(); i.secret.type = 'text'; }, 'Make a strong one'), btn('word', () => { i.secret.type = i.secret.type === 'text' ? 'password' : 'text'; }, 'Show or hide')));
}

// ---- backup ----
export function backup() { const a = h('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(S.D, null, 1)], { type: 'application/json' })); a.download = `kaha-backup-${today()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e3); tell('Backup downloaded.'); }
export const restore = () => new Promise(done => {
  const f = h('input'); f.type = 'file'; f.accept = '.json';
  f.onchange = async () => { try { const x = JSON.parse(await f.files[0].text()); if (confirm('This replaces everything in Kaha with the backup. Continue?')) { const r = await api('data', 'PUT', { ...x, rev: S.D.rev }); if (r.status === 409) throw new Error('Kaha changed in another tab. Try again.'); S.D = r.j; lock(); tell('Backup restored.'); } } catch (e) { tell('Could not restore it: ' + e.message); } done(); }; f.click();
});

const P = {
  list() {
    const l = S.D.tasks.filter(t => t.col < 2);
    return ['Your list', rows(l.map(t => row(btn('name', () => { hooks.close(); hooks.start(t.title, t.id); }, t.title), S.D.now?.id === t.id && 'You’re on this now', btn('word', () => ask('Edit', [['title', 'What', t.title]], v => { if (!v.title) return 'Write something first.'; change(d => { const x = d.tasks.find(y => y.id === t.id); if (x) x.title = v.title; if (d.now?.id === t.id) d.now.title = v.title; }); }), 'Edit'), S.D.now?.id !== t.id && btn('word', () => remove('tasks', t, t.title), 'Remove')))), !l.length && empty('Nothing here yet. Ideas you keep and things you leave unfinished land here.')];
  },
  dates() {
    const now = today(), l = S.D.dates.map(d => [d, next(d, now)]).filter(x => x[1]).sort((a, b) => (a[1] + a[0].time).localeCompare(b[1] + b[0].time));
    return ['Dates', rows(l.map(([d, s]) => { const b = toBS(s), n = diff(now, s); return row(h('p', 'name', d.title), [n < 0 ? 'Late' : n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : `In ${n} days`, show(s, { weekday: 'long', day: 'numeric', month: 'long' }), b && `${b.d} ${MONTHS[b.m]}`, time(d.time), d.repeat && REPEATS[d.repeat].toLowerCase()].filter(Boolean).join(', '),
      btn('word', () => undoable(`Done: ${d.title}.`, x => { const y = x.dates.find(z => z.id === d.id); if (y) y.done = [...(y.done || []), s].slice(-90); }), 'Done'), btn('word', () => editDate(d), 'Edit'), btn('word', () => window.open(gcal(d, s), '_blank', 'noopener'), 'Google Calendar'), btn('word', () => remove('dates', d, d.title), 'Remove')); })), !l.length && empty('Nothing coming up. Type something like “internet 5 jan every month” in the box.')];
  },
  posts() {
    const l = [...S.posts.posts].sort((a, b) => (left(b).length > 0) - (left(a).length > 0) || b.time - a.time);
    return ['Posts', folderBar('folder', 'posts', S.posts.error, S.D.settings.folder && btn('word', () => ask('Platforms', [['p', 'One on each line', S.D.settings.platforms.join('\n'), 'area']], v => { const x = [...new Set(v.p.split('\n').map(s => s.trim()).filter(Boolean))]; if (!x.length) return 'Keep at least one.'; change(d => { d.settings.platforms = x; }); }), 'Platforms')),
      S.D.settings.folder && !S.posts.error && !l.length && empty('No videos or pictures in this folder yet.'),
      h('ul', 'grid', l.map(p => h('li', '', thumb(p), h('p', 'name', p.name), h('div', 'do', S.D.settings.platforms.map(n => { const y = !!S.D.posts[p.id]?.[n], e = btn('yn', () => tick(p, n, !y), `${n} ${y ? 'yes' : 'no'}`); e.ariaPressed = y; return e; })),
        h('div', 'do', btn('word', () => launch('open', p), 'Open'), btn('word', () => launch('reveal', p), 'Show in folder'), left(p).length > 0 && !S.D.tasks.some(t => t.post === p.id && t.col < 2) && btn('word', () => { const id = uid(); undoable('It’s on your list.', d => d.tasks.unshift({ id, title: `Post ${p.name} everywhere`, col: 0, post: p.id })); }, 'Put on my list')))))];
  },
  documents() {
    return ['Documents', folderBar('docs', 'documents', S.docs.error), S.D.settings.docs && !S.docs.error && !S.docs.docs.length && empty('No documents in this folder yet.'),
      rows(S.docs.docs.map(p => row(h('p', 'name', p.name), [p.sub, ago(p.time)].filter(Boolean).join(', '), btn('word', () => launch('open', p), 'Open'), btn('word', () => launch('reveal', p), 'Show in folder'), btn('word', () => editDate({ title: p.name.replace(/\.\w+$/, '') + ' expires', date: '', time: '', repeat: '' }), 'Add expiry date'))))];
  },
  projects() {
    return ['Claude Code', !S.act.folders.length && empty('No Claude Code work found on this PC yet.'), rows(S.act.folders.map(f => { const s = f.sessions[0], n = f.sessions.reduce((a, x) => a + x.agentCount, 0);
      return row(h('p', 'name', f.name), [f.live ? (n ? many(n, 'agent') + ' working now' : 'Working now') : 'Last worked ' + ago(f.asked || f.time), s.title].filter(Boolean).join(', '), btn('word', () => carryOn(f), 'Copy the command to carry on')); }).map((e, i) => { const s = S.act.folders[i].sessions[0]; if (s.prompt) e.firstChild.append(h('p', 'left', `You last said: “${s.prompt.slice(0, 260)}${s.prompt.length > 260 ? '…' : ''}”`)); return e; }))];
  },
  goals() {
    return ['Goals', h('div', 'do', btn('word first', () => editGoal(), 'Add a goal')), rows(S.D.goals.map(g => { const n = g.steps.filter(s => s.done).length, nx = g.steps.find(s => !s.done);
      return row(h('p', 'name big', lit(g.title, g.steps.length ? n / g.steps.length : -.03)), g.steps.length ? `${n} of ${g.steps.length} steps${nx ? `. Next: ${nx.t}` : '. All done.'}` : 'No steps yet', nx && btn('word', () => edit('goals', g, x => { const s = x.steps.find(y => !y.done); if (s) s.done = true; }), 'Step done'), btn('word', () => editGoal(g), 'Edit'), btn('word', () => remove('goals', g, g.title), 'Remove')); })), !S.D.goals.length && empty('The name of a goal lights up as you finish its steps.')];
  },
  spent() {
    const m = today().slice(0, 7), l = [...S.D.spent].reverse().sort((a, b) => b.on.localeCompare(a.on)), sum = k => l.filter(x => x.on.startsWith(k)).reduce((a, x) => a + x.amount, 0), last = add(m + '-01', -1).slice(0, 7);
    return [rs(sum(m)), h('p', 'small', `Spent in ${show(m + '-01', { month: 'long' })}${sum(last) ? `. ${rs(sum(last))} in ${show(last + '-01', { month: 'long' })}.` : '.'}`), rows(l.slice(0, 200).map(x => row(h('p', 'name', `${x.what}, ${rs(x.amount)}`), show(x.on, { weekday: 'long', day: 'numeric', month: 'long' }), btn('word', () => remove('spent', x, x.what), 'Remove')))), !l.length && empty('Nothing yet. Type something like “petrol 500” in the box.')];
  },
  days() {
    const t = Date.now(), { trail, now, ideas } = S.D, keys = [...new Set([...trail.map(s => W.dayOf(s.from)), ...(now ? [W.dayOf(now.from)] : [])])].sort().reverse().slice(0, 30), d0 = W.dayOf(t);
    return ['Your days', !keys.length && empty('Nothing yet. Each day shows what you were on, lit up as far as you got.'), keys.map(k => { const d = W.day(trail, now, k, t), n = ideas.filter(i => i.at && W.dayOf(i.at) === k).length;
      return h('section', 'day', h('h3', '', k === d0 ? 'Today' : k === add(d0, -1) ? 'Yesterday' : show(k, { weekday: 'long', day: 'numeric', month: 'long' })), h('p', 'small', [`${d.on < 1 ? 'Under a minute' : W.say(d.on)} on track`, d.times && `wandered ${d.times === 1 ? 'once' : d.times + ' times'} for ${d.off < 1 ? 'under a minute' : W.say(d.off)}`, n && `${many(n, 'idea')} put to sleep`].filter(Boolean).join(', ')),
        h('ul', '', d.segs.map(s => h('li', s.off ? 'off' : '', h('p', 'name', lit(s.title, s.end === 'pugyo' ? 1 : Math.max(.02, W.light(W.mins(s, t))))), h('p', 'small', `${W.mins(s, t) < 1 ? 'Under a minute' : W.say(W.mins(s, t))}, ${{ pugyo: 'pugyo', left: 'left unfinished', on: 'on it now' }[s.end]}`))))); })];
  },
  passwords() {
    if (!S.D.vault) return ['Passwords', empty('A locked place for passwords and private details. One master password opens it, and only you know it. If you forget it, nobody can open it again.'), h('div', 'do', btn('word first', () => setMaster(false), 'Set a master password'))];
    if (!S.vault) {
      const i = h('input'), e = h('p', 'err'), f = h('form', 'unlock', i, h('button', 'word first', 'Unlock')); i.type = 'password'; i.ariaLabel = i.placeholder = 'Master password'; e.setAttribute('role', 'alert'); setTimeout(() => i.focus());
      f.onsubmit = async x => { x.preventDefault(); e.textContent = 'Opening…'; try { S.vault = await vault.unlock(i.value, S.D.vault); i.blur(); touch(); hooks.paint(); } catch { e.textContent = 'That master password isn’t right.'; i.select(); } };
      return ['Passwords', f, e];
    }
    return ['Passwords', h('p', 'small', 'Locks by itself after 5 minutes, or when you go back.'), h('div', 'do', btn('word first', () => editSecret(), 'Add'), btn('word', () => setMaster(true), 'Change master password'), btn('word', () => { lock(); hooks.paint(); }, 'Lock now')), !S.vault.items.length && empty('Nothing here yet.'),
      rows([...S.vault.items].sort((a, b) => a.name.localeCompare(b.name)).map(s => { const hide = [s.user, s.secret && '••••••••'].filter(Boolean).join(', '), m = h('p', 'small', hide), n = h('p', 'left'); return row([h('p', 'name', s.name), m, n], '', btn('word', () => { const on = m.dataset.on = m.dataset.on ? '' : '1'; m.textContent = on ? [s.user, s.secret].filter(Boolean).join(', ') : hide; n.textContent = on ? s.note || '' : ''; }, 'Show or hide'), s.user && btn('word', () => copy(s.user, 'Username copied.'), 'Copy username'), s.secret && btn('word', () => copy(s.secret, 'Password copied. It clears in 30 seconds.').then(() => setTimeout(() => navigator.clipboard.writeText('').catch(() => {}), 3e4)), 'Copy password'), btn('word', () => editSecret(s), 'Edit'), btn('word', () => confirm(`Delete ${s.name}? This can’t be undone.`) && keepVault(S.vault.items.filter(x => x.id !== s.id)), 'Delete')); }))];
  },
  help() {
    const eg = [['redo the whole website', 'An idea. It sleeps until tomorrow, then Kaha asks if you still want it.'], ['internet 5 jan every month', 'Comes back on that day.'], ['dentist bholi 3pm', 'Bholi, parsi, baje and Nepali months all work.'], ['salary 1 magh every month', 'Repeats by the Nepali month.'], ['petrol 500', 'Saved as money spent.'], ['licence', 'Opens that file, if it’s in your documents or posts folder.']];
    const go = [['list', 'things you can pick'], ['days', 'where your time went'], ['dates', 'bills and visits'], ['spent', 'this month’s money'], ['posts', 'what’s published where'], ['documents', 'your files'], ['projects', 'where you left off in Claude Code'], ['goals', 'and their steps'], ['passwords', 'locked'], ['backup', 'save a copy of everything'], ['restore', 'bring a copy back']];
    return ['Just type', rows(eg.map(([a, b]) => h('li', 'eg', h('p', 'name', a), h('p', 'small', b)))), h('h3', '', 'Or call something up'), h('ul', 'calls', go.map(([a, b]) => h('li', '', btn('name', () => a === 'backup' ? backup() : a === 'restore' ? restore().then(() => hooks.load()) : hooks.show(a), a), h('span', 'small', b)))), 'Notification' in window && Notification.permission === 'default' && h('div', 'do', btn('word', () => Notification.requestPermission().then(() => hooks.paint()), 'Let Kaha call you when you wander'))];
  },
};
export function draw(name) { const [title, ...body] = P[name](); return { title, body }; }
