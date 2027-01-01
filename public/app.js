import { show, next } from './dates.js';
import { understand } from './parse.js';
import * as W from './way.js';
import { S, hooks, app, $, uid, today, clock, time, many, h, btn, lit, api, change, tell, undoable, launch, carryOn } from './core.js';
import { draw, REPEATS, backup, restore, lock } from './panels.js';

const box = $('#in'), DARK = -.03;
let gap = null, drift = null, arrived = null, later = false, wakeNow = false, pick = 0, can = [], key = '', floating = null;

// ---- what the room says right now ----
const clockOf = t => new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
function since(t) {
  if (!t) return 'You wrote this down before';
  const d = Math.round((Date.parse(W.dayOf(Date.now())) - Date.parse(W.dayOf(t))) / 864e5);
  return d === 1 ? 'Yesterday you wanted this' : `On ${show(W.dayOf(t), d < 7 ? { weekday: 'long' } : { day: 'numeric', month: 'long' })} you wanted this`;
}
function scene() {
  const { D } = S, n = D.now, t = Date.now();
  if (arrived) return { k: 'done', line: 'Pugyo.', p: 1, w: 1, sub: `${arrived.title}, ${W.say(arrived.m)}`, acts: [] };
  if (n && gap) return { k: 'gap', line: 'Kaha pugyo?', p: 1, w: 0, sub: `You were on “${n.title}” until ${clockOf(gap)}.`, acts: [['Still on it', stay], ['Pugyo', () => finish(gap)], ['I stopped', () => leave(gap)]] };
  if (n && drift) return { k: 'drift' + drift.cwd, line: 'Kaha pugyo?', p: 1, w: 0, sub: `You’re on “${n.title}”, but you just started on ${drift.name} in Claude Code.`, acts: [['Let it sleep, go back', goBack], ['Switch to it', switchTo], ['It’s part of this', partOf]] };
  if (n && !wakeNow) { const m = W.mins(n, t), p = W.light(m); return { k: 'on' + n.id + n.from, ask: 'Kaha pugyo?', line: n.title, p: Math.max(.015, p), w: p, sub: W.say(m), acts: [['Pugyo', () => finish()], ['Leave it', () => leave()]] }; }
  const up = W.waking(D.ideas, t);
  if (up.length && !later) return { k: 'wake' + up[0].id, ask: since(up[0].at), line: up[0].text, p: 1, w: .35, sub: up.length > 1 ? `${up.length - 1} more after this` : '', acts: [['Still want it', () => keep(up[0])], ['Let it go', () => letGo(up[0])], ['Not now', () => { later = true; wakeNow = false; paint(); }]] };
  wakeNow = false;
  const day = W.day(D.trail, null, W.dayOf(t), t), total = day.on + day.off;
  return { k: 'pick', line: 'Kaha jane?', p: 1, w: .2, sub: total >= 1 ? `Today so far: ${W.say(day.on)} on track${day.times ? `, wandered ${day.times === 1 ? 'once' : day.times + ' times'}` : ''}.` : D.tasks.some(x => x.col < 2) ? 'Pick one, or type where you’re going.' : 'Type one thing and press Enter.', acts: [], picks: D.tasks.filter(x => x.col < 2) };
}

// Big when short, smaller when long, and never wider than its longest word allows.
function size(s) {
  const n = s.length, long = Math.max(...s.split(/\s+/).map(w => w.length));
  return Math.min(n < 15 ? 12.5 : n < 27 ? 10.4 : n < 50 ? 7.8 : n < 95 ? 5.6 : 4.2, 145 / long);
}

// quiet: only time has passed, so an open panel can stay as it is
function paint(quiet) {
  if (!S.D) return;
  const s = scene(), fresh = s.k !== key, picks = (s.picks || []).map(t => t.id + t.title).join();
  app.style.setProperty('--w', `${s.w * 100}%`);
  document.title = s.k.startsWith('on') ? `${s.sub} · ${s.line}` : s.line;
  $('#ask').textContent = s.ask || ''; $('#sub').textContent = s.sub || '';
  if (fresh) {
    key = s.k;
    const e = lit(s.line, DARK), one = $('#line'); one.style.setProperty('--size', size(s.line)); one.replaceChildren(e);
    void e.offsetWidth; e.style.setProperty('--p', `${s.p * 100}%`);
    $('#acts').replaceChildren(...s.acts.map(([t, f], i) => { const b = btn('word' + (i ? '' : ' first'), f, t); if (t === 'Pugyo') b.title = 'Done'; return b; }));
  } else $('#line .lit').style.setProperty('--p', `${s.p * 100}%`);
  if (fresh || $('#picks').dataset.k !== picks) {
    const all = s.picks || []; $('#picks').dataset.k = picks;
    $('#picks').replaceChildren(...all.slice(0, 4).map(t => h('li', '', btn('name', () => start(t.title, t.id), t.title))), ...(all.length > 4 ? [h('li', '', btn('word', () => show_('list'), `All ${all.length}`))] : []));
  }
  box.placeholder = s.k === 'pick' ? 'Where are you going?' : 'Something else on your mind?'; box.ariaLabel = box.placeholder;
  foot(); due(); tools(); if (S.panel && quiet !== true) panel();
}
hooks.paint = () => paint();

function foot() {
  const t = Date.now(), n = S.note, z = W.asleep(S.D.ideas, t).length, up = S.D.now && !wakeNow ? W.waking(S.D.ideas, t).length : 0, sig = n ? 'n' + n.id : `${z}/${up}`, e = $('#note');
  if (e.dataset.k === sig) return; e.dataset.k = sig;
  e.replaceChildren(...(n ? [n.text, n.undo ? ' ' : '', ...(n.undo ? [btn('word', n.undo, 'Undo')] : [])] : [z ? `${many(z, 'idea')} asleep until tomorrow. ` : '', ...(up ? [btn('word', () => { wakeNow = true; later = false; paint(); }, `${many(up, 'idea')} woke up`)] : [])]));
}
function due() {
  const now = today(), l = S.D.dates.map(d => [d, next(d, now)]).filter(x => x[1] && x[1] <= now), sig = l.map(x => x[0].id + x[0].title + x[1]).join() + now, e = $('#due');
  if (e.dataset.k === sig) return; e.dataset.k = sig;
  e.replaceChildren(...l.slice(0, 3).map(([d, on]) => h('li', '', h('span', '', `${on < now ? 'Late' : 'Today'}: ${d.title}${d.time ? `, ${time(d.time)}` : ''}`), btn('word', () => undoable(`Done: ${d.title}.`, x => { const y = x.dates.find(z => z.id === d.id); if (y) y.done = [...(y.done || []), on].slice(-90); }), 'Done'))), ...(l.length > 3 ? [h('li', '', btn('word', () => show_('dates'), `${l.length - 3} more`))] : []));
}
function tools() {
  const float = 'documentPictureInPicture' in window && !floating, ring = !float && !floating && 'Notification' in window && Notification.permission === 'default', e = $('#tools'), sig = `${float}${ring}`;
  if (e.dataset.k === sig) return; e.dataset.k = sig;
  e.replaceChildren(...(float ? [btn('word', floatOn, 'Keep it on top')] : ring ? [btn('word', () => Notification.requestPermission().then(paint), 'Let it call me')] : []));
}

// ---- the one thing ----
function start(title, id) {
  const same = S.D.tasks.find(t => t.col < 2 && (id ? t.id === id : t.title.toLowerCase() === title.toLowerCase())), it = { id: same?.id || uid(), title: same?.title || title }, t = Date.now(), homes = W.homesFor(it.title, S.act.folders);
  arrived = gap = drift = null; seen(t);
  change(d => W.begin(d, it, t, homes)); box.focus();
}
hooks.start = start;
function finish(t = Date.now()) {
  const n = S.D.now; arrived = { title: n.title, m: W.mins(n, t) }; gap = drift = null;
  undoable('Finished.', d => W.end(d, t, 'pugyo'), () => { arrived = null; });
  setTimeout(() => { arrived = null; paint(); }, 2800); box.focus();
}
function leave(t = Date.now()) { gap = drift = null; undoable('Left unfinished. It’s first on your list.', d => W.end(d, t, 'left')); box.focus(); }
function stay() { const away = Date.now() - gap; gap = null; change(d => { if (d.now) d.now.away += away; }); box.focus(); }

// ---- ideas ----
function sleep(lines) {
  const at = Date.now(), add = lines.map(text => ({ id: uid(), text, at, state: 'asleep' }));
  undoable(lines.length > 1 ? `${lines.length} ideas asleep until tomorrow.` : 'Asleep until tomorrow.', d => d.ideas.push(...add), () => { if (lines.length === 1) { box.value = lines[0]; means(); } });
}
function keep(i) { const k = uid(); undoable('Kept. It’s on your list.', d => { const x = d.ideas.find(y => y.id === i.id); if (x) x.state = 'kept'; d.tasks.unshift({ id: k, title: i.text, col: 0 }); }); }
function letGo(i) {
  $('#line .lit').style.setProperty('--p', `${DARK * 100}%`);
  setTimeout(() => undoable('Gone.', d => { const x = d.ideas.find(y => y.id === i.id); if (x) x.state = 'gone'; }), 650);
}
// The typed words go out like lights, right to left.
function lightsOut(text) {
  const r = box.getBoundingClientRect(), e = lit(text, 1, 'ghost'); e.style.left = r.left + 'px'; e.style.top = r.top + 'px'; e.style.width = r.width + 'px'; e.ariaHidden = 'true';
  app.append(e); app.classList.add('falling'); void e.offsetWidth; e.style.setProperty('--p', `${DARK * 100}%`); setTimeout(() => { e.remove(); if (!$('.ghost')) app.classList.remove('falling'); }, 900);
}

// ---- wandering ----
function look() {
  const f = S.D && W.stray(S.D.now, S.act.folders); if (!S.D?.now) { drift = null; return; }
  if (!f) return;
  if (f.first) return void change(d => { if (d.now && !d.now.homes.length) d.now.homes = [f.cwd]; });
  if (drift?.cwd === f.cwd && drift.asked === f.asked) return;
  drift = f; paint();
  if ('Notification' in window && Notification.permission === 'granted' && !floating && !document.hasFocus()) { const n = new Notification('Kaha pugyo?', { body: `You’re on “${S.D.now.title}”, but you just started on ${f.name}.`, tag: 'kaha' }); n.onclick = () => { window.focus(); n.close(); }; }
}
function goBack() {
  const f = drift, t = Date.now(), last = [...f.sessions].sort((a, b) => b.asked - a.asked)[0].prompt, text = `${f.name}: ${last.split('\n')[0].slice(0, 90)}`, id = uid(); drift = null;
  undoable(`${f.name} is asleep until tomorrow.`, d => { if (d.now) d.now.asked = f.asked; if (!W.asleep(d.ideas, t).some(i => i.text.startsWith(f.name + ':'))) d.ideas.push({ id, text, at: t, state: 'asleep' }); }); box.focus();
}
function switchTo() { const f = drift, t = Date.now(), same = S.D.tasks.find(x => x.col < 2 && x.title === f.name), id = same?.id || uid(); drift = null; change(d => W.begin(d, { id, title: f.name }, t, [f.cwd])); box.focus(); }
function partOf() { const f = drift; drift = null; change(d => { if (d.now) { d.now.homes = [...d.now.homes, f.cwd]; d.now.asked = f.asked; } }); box.focus(); }

// ---- the box ----
const DO = { list: 'Show your list', dates: 'Show dates', posts: 'Show posts', documents: 'Show documents', projects: 'Show Claude Code projects', goals: 'Show goals', spent: 'Show what you spent', days: 'Show your days', passwords: 'Open passwords', help: 'Show what you can type', backup: 'Download a backup', restore: 'Restore a backup' };
function label(a) {
  if (a.do === 'show') return DO[a.panel];
  if (a.do === 'open') return `Open ${a.file.name}`;
  if (a.do === 'continue') return `Copy the command to carry on with ${a.folder.name}`;
  if (a.do === 'date') return `Save for ${show(a.date, { weekday: 'short', day: 'numeric', month: 'short' })}${a.time ? `, ${time(a.time)}` : ''}${a.repeat ? `, ${REPEATS[a.repeat].toLowerCase()}` : ''}: ${a.title}`;
  if (a.do === 'spent') return `Save Rs. ${a.amount.toLocaleString('en-IN')} on ${a.what}`;
  if (a.do === 'task') return `Go: ${a.task.title}`;
  return a.do === 'go' ? (unfinished() ? 'Go there now anyway' : 'Go there now') : 'Let it sleep until tomorrow';
}
function run(a) {
  const text = box.value.trim(); box.value = ''; pick = 0; means();
  if (a.do === 'show') return a.panel === 'backup' ? backup() : a.panel === 'restore' ? restore().then(load) : show_(a.panel);
  if (a.do === 'open') return launch('open', a.file);
  if (a.do === 'continue') return carryOn(a.folder);
  if (a.do === 'go') return start(text);
  if (a.do === 'task') return start(a.task.title, a.task.id);
  if (a.do === 'sleep') { lightsOut(text); return sleep([text]); }
  const id = uid(), back = () => { box.value = text; means(); };
  if (a.do === 'date') undoable(`Saved for ${show(a.date, { weekday: 'long', day: 'numeric', month: 'long' })}.`, d => d.dates.push({ id, title: a.title, date: a.date, time: a.time, repeat: a.repeat, done: [] }), back);
  if (a.do === 'spent') undoable(`Rs. ${a.amount.toLocaleString('en-IN')} on ${a.what}, saved.`, d => d.spent.push({ id, what: a.what, amount: a.amount, on: today() }), back);
}
// Something was left half done today, so anything brand new is a jump.
const unfinished = () => !S.D.now && W.day(S.D.trail, null, W.dayOf(Date.now()), Date.now()).open;
function means() {
  can = S.D ? understand(box.value, { on: !!S.D.now, left: unfinished(), today: today(), clock: clock(), files: [...S.docs.docs, ...S.posts.posts], folders: S.act.folders, tasks: S.D.tasks.filter(t => t.col < 2) }) : [];
  pick = Math.max(0, Math.min(pick, can.length - 1));
  $('#means').replaceChildren(...can.map((a, i) => { const e = h('li', i === pick ? 'sel' : '', label(a), i === pick && h('small', '', 'Enter')); e.id = 'm' + i; e.role = 'option'; e.ariaSelected = i === pick; e.onpointerdown = x => { x.preventDefault(); run(a); }; return e; }));
  box.ariaExpanded = can.length > 0; can.length ? box.setAttribute('aria-activedescendant', 'm' + pick) : box.removeAttribute('aria-activedescendant');
  $('#below').classList.toggle('typing', can.length > 0);
}
box.oninput = () => { pick = 0; means(); };
box.onkeydown = e => {
  if (e.isComposing) return;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { if (can.length) { e.preventDefault(); pick = (pick + (e.key === 'ArrowDown' ? 1 : -1) + can.length) % can.length; means(); } }
  if (e.key === 'Escape' && box.value) { box.value = ''; pick = 0; means(); }
};
$('#box').onsubmit = e => { e.preventDefault(); if (can[pick]) run(can[pick]); };
// Paste a whole list and every line goes to sleep.
box.onpaste = e => {
  const l = e.clipboardData.getData('text').split(/\r?\n/).map(x => x.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').trim()).filter(Boolean);
  if (l.length > 1 && !box.value) { e.preventDefault(); sleep(l); }
};
$('#help').onclick = () => show_('help');
// Esc goes back, and typing anywhere lands in the box.
function keys(doc) {
  doc.addEventListener('keydown', e => {
    if ($('dialog').open) return;
    if (S.panel) { if (e.key === 'Escape') { e.preventDefault(); close(); } return; }
    if (app.ownerDocument === doc && e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey && e.target !== box) box.focus();
  });
}
keys(document);

// ---- panels: everything else, called up by name ----
function panel() {
  const p = $('#panel'), f = p.ownerDocument.activeElement;
  if (p.contains(f) && /INPUT|SELECT|TEXTAREA/.test(f.tagName)) return;
  const at = p.scrollTop, was = p.dataset.k === S.panel, i = p.contains(f) ? [...p.querySelectorAll('button')].indexOf(f) : -1, { title, body } = draw(S.panel), name = h('h2', '', title); name.id = 'ptitle';
  p.replaceChildren(h('div', 'top', name, btn('word first back', close, 'Back')), ...body.flat(Infinity).filter(Boolean), ...(S.note ? [h('p', 'said', S.note.text, S.note.undo && ' ', S.note.undo && btn('word', S.note.undo, 'Undo'))] : []));
  p.dataset.k = S.panel; p.scrollTop = was ? at : 0;
  if (i >= 0) { const b = p.querySelectorAll('button'); b[Math.min(i, b.length - 1)].focus({ preventScroll: true }); }
}
function show_(name) { S.panel = name; S.note = null; $('#panel').hidden = false; $('#room').inert = true; panel(); $('#panel').focus(); if (name === 'posts' || name === 'documents' || name === 'projects') load(); }
function close() { if (S.panel === 'passwords') lock(); S.panel = null; $('#panel').hidden = true; $('#panel').replaceChildren(); $('#room').inert = false; paint(); box.focus(); }
hooks.show = show_; hooks.close = close;

// ---- float on top of every window (Chrome and Edge) ----
async function floatOn() {
  try {
    const w = await window.documentPictureInPicture.requestWindow({ width: 440, height: 270 });
    const l = w.document.createElement('link'); l.rel = 'stylesheet'; l.href = new URL('style.css', location.href).href; w.document.head.append(l); w.document.title = 'Kaha'; w.document.documentElement.lang = 'en';
    w.document.body.append(app); document.querySelector('#away').hidden = false; floating = w; keys(w.document); paint(); box.focus();
    w.addEventListener('pagehide', () => { floating = null; document.body.prepend(app); document.querySelector('#away').hidden = true; paint(); }, { once: true });
  } catch (e) { tell('Could not float it: ' + e.message); }
}

// ---- time ----
function seen(t) { try { const was = +localStorage.kahaSeen || 0; localStorage.kahaSeen = t; return was; } catch { return 0; } }
function beat() {
  const t = Date.now(), was = seen(t), n = S.D?.now;
  if (n && !gap && was && t - was > 20 * 6e4 && t - n.from > 20 * 6e4) gap = Math.max(was, n.from);   // the PC slept or Kaha was closed
  paint(true);
}
async function load() {
  try { const [p, d, c] = await Promise.all([api('posts'), api('docs'), api('activity')]); S.posts = p.j; S.docs = d.j; S.act = c.j; look(); paint(); } catch { /* the next beat says so */ }
}
hooks.load = load;
setInterval(beat, 5000);
setInterval(async () => { try { const a = (await api('activity')).j, same = JSON.stringify(a) === JSON.stringify(S.act); S.act = a; look(); if (!same && S.panel === 'projects') paint(); } catch { tell('Kaha stopped. Start it again on your PC.'); } }, 10000);
addEventListener('focus', () => { if (S.D && !S.panel) load(); });

api('data').then(r => { S.D = r.j; beat(); means(); box.focus(); return load(); }).catch(e => { $('#line').textContent = 'Kaha could not start.'; $('#sub').textContent = e.message; });
