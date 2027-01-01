// Shared by the main screen and the panels: the data, saving, undo, and small helpers.
export const S = { D: null, posts: { posts: [], error: '' }, docs: { docs: [], error: '' }, act: { found: true, folders: [] }, vault: null, note: null, panel: null };
export const hooks = { paint() {}, start() {}, close() {}, show() {} };
export const app = document.querySelector('#app');
export const $ = s => app.querySelector(s);
export const uid = () => crypto.randomUUID();
export const today = () => new Date().toLocaleDateString('en-CA');
export const clock = () => new Date().toTimeString().slice(0, 5);
export const time = t => t ? new Date('2000-01-01T' + t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : '';
export const many = (n, one, more = one + 's') => `${n} ${n === 1 ? one : more}`;

export const h = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids.flat(Infinity).filter(x => x != null && x !== false && x !== '')); return e; };
export const btn = (cls, fn, ...kids) => { const e = h('button', cls, ...kids); e.type = 'button'; e.onclick = fn; return e; };
// Text that is lit up to a point. p goes from 0 to 1, and -0.03 is fully dark.
export const lit = (text, p, cls = '') => { const e = h('span', `lit ${cls}`, text); e.style.setProperty('--p', `${p * 100}%`); return e; };

export async function api(path, method = 'GET', body) {
  const r = await fetch('/api/' + path, { method, headers: { 'X-Kaha': '1' }, body: body && JSON.stringify(body) });
  const j = await r.json(); if (!r.ok && r.status !== 409) throw new Error(j.error);
  return { status: r.status, j };
}

// Apply a change, show it, save it. If another tab saved first, redo the change on the newer data.
const pending = []; let saving = Promise.resolve();
export function change(f) {
  f(S.D); pending.push(f); hooks.paint();
  saving = saving.then(async () => {
    for (let i = 0; i < 4 && pending.length; i++) {
      const sent = pending.length, r = await api('data', 'PUT', S.D);
      if (r.status === 200) { S.D.rev = r.j.rev; pending.splice(0, sent); return; }
      S.D = r.j; pending.forEach(g => g(S.D)); hooks.paint();
    }
    if (pending.length) throw new Error('another Kaha tab keeps changing things. Close it and try again.');
  }).catch(e => tell('Not saved: ' + e.message));
  return saving;
}

let timer, count = 0;
export function tell(text, undo) {
  S.note = { id: ++count, text, undo }; clearTimeout(timer);
  timer = setTimeout(() => { S.note = null; hooks.paint(); }, 8000); hooks.paint();
}
// A change you can take back for a few seconds.
export function undoable(text, f, back) {
  const before = structuredClone(S.D); change(f);
  tell(text, () => {
    change(d => { const { rev } = d; for (const k of Object.keys(d)) delete d[k]; Object.assign(d, structuredClone(before), { rev }); });
    S.note = null; back?.(); hooks.paint();
  });
}

export const copy = (text, said) => navigator.clipboard.writeText(text).then(() => tell(said), () => tell('Could not copy that.'));
export const launch = (how, file) => api(`${how}/${file.id}`, 'POST').then(() => tell(how === 'open' ? `Opening ${file.name}` : 'Opening the folder'), e => tell(e.message));
export const carryOn = f => copy(`cd "${f.cwd}"; claude --resume ${f.sessions[0].id}`, 'Copied. Paste it in PowerShell to carry on.');

// A small form on top of everything.
export function ask(title, fields, save, label = 'Save') {
  const g = $('dialog'), f = h('form'), err = h('p', 'err'), inp = {}; err.setAttribute('role', 'alert');
  f.append(h('h3', '', title), ...fields.map(([k, name, val, type]) => {
    let e;
    if (Array.isArray(type)) { e = h('select', '', type.map(([v, t]) => { const o = h('option', '', t); o.value = v; return o; })); e.value = val ?? ''; }
    else if (type === 'area') { e = h('textarea'); e.value = val ?? ''; } else { e = h('input'); e.type = type || 'text'; e.value = val ?? ''; e.autocomplete = type === 'password' ? 'new-password' : 'off'; }
    inp[k] = e; return h('label', '', name, e);
  }), err, h('div', 'do', h('button', 'word first', label), btn('word', () => g.close(), 'Cancel')));
  f.onsubmit = async e => {
    e.preventDefault();
    const v = Object.fromEntries(Object.entries(inp).map(([k, x]) => [k, x.type === 'password' || x.tagName === 'TEXTAREA' ? x.value : x.value.trim()])), bad = await save(v);
    if (bad) err.textContent = bad; else g.close();
  };
  g.onclose = () => { g.replaceChildren(); hooks.paint(); };
  g.replaceChildren(f); g.showModal(); return inp;
}
