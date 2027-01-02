// Saves everything in one JSON file, with one backup copy per day.
import fs from 'node:fs';
import path from 'node:path';
import { promises as fsp } from 'node:fs';
import { weekOf, show } from '../public/dates.js';

const LISTS = ['projects', 'tasks', 'dates', 'goals', 'ideas'];

export const empty = () => ({
  rev: 0,
  projects: [{ id: 'personal', name: 'Personal', color: 'pink', next: '', folders: [] }],
  tasks: [], dates: [], goals: [], ideas: [], posts: {}, vault: null,
  today: { date: '', task: '' },
  settings: { folder: '', docs: '', backup: '', platforms: ['TikTok', 'Facebook', 'YouTube'] },
});

export function valid(d) {
  const obj = x => x && typeof x === 'object' && !Array.isArray(x);
  return obj(d) && LISTS.every(k => Array.isArray(d[k]) && d[k].every(x => obj(x) && typeof x.id === 'string'))
    && obj(d.posts) && obj(d.today) && obj(d.settings)
    && (d.vault == null || (obj(d.vault) && ['salt', 'iv', 'ct'].every(k => typeof d.vault[k] === 'string')))
    && typeof d.settings.folder === 'string' && Array.isArray(d.settings.platforms) && ['docs', 'backup'].every(k => d.settings[k] == null || typeof d.settings[k] === 'string');
}

// Data last saved by the one-screen version. Turned back into this shape, with nothing lost.
export function older(d) {
  if (!d || d.v !== 2 || !Array.isArray(d.tasks) || !Array.isArray(d.ideas)) return d;
  const { v, now, ...rest } = d, base = empty(), o = { ...base, ...rest, settings: { ...base.settings, ...d.settings } };
  if (!Array.isArray(o.projects) || !o.projects.length) o.projects = base.projects;
  const project = x => o.projects.some(p => p.id === x.project) ? x.project : o.projects[0].id, week = weekOf(new Date().toLocaleDateString('en-CA'));
  const good = new Set(d.ideas.filter(i => i.state === 'kept' && d.tasks.some(t => t.id === 'k' + i.id && t.col === 0)).map(i => i.id));
  o.tasks = d.tasks.filter(t => !(t.id[0] === 'k' && good.has(t.id.slice(1)))).map(t => ({ ...t, project: project(t), week: t.week || week, doneOn: t.doneOn || '', col: now?.id === t.id ? 1 : t.col }));
  o.ideas = d.ideas.filter(i => i.state !== 'kept' || good.has(i.id)).map(i => ({ ...i, project: project(i), state: { asleep: 'Rough', kept: 'Good', gone: 'Dropped' }[i.state] || i.state }));
  o.dates = (d.dates || []).map(x => ({ ...x, project: project(x) }));
  return o;
}

const DAY = /^\d{4}-\d\d-\d\d\.json$/, SPARE = /^kaha-\d{4}-\d\d-\d\d\.json$/, KEEP = 30;
const day = () => new Date().toLocaleDateString('en-CA');
const stamp = () => new Date().toLocaleString('sv').replace(/\D+/g, '-');
// Gives back nothing when the text is damaged or is not Kaha's.
const parse = text => { try { const raw = JSON.parse(text.replace(/^\uFEFF/, '')), d = older(raw); return valid(d) ? { d, raw } : null; } catch { return null; } };
// The new file is complete and on the disk before it replaces the old one, so a power cut can't leave half a file.
function write(file, text) {
  const fd = fs.openSync(file + '.tmp', 'w');
  try { fs.writeFileSync(fd, text); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  fs.renameSync(file + '.tmp', file);
}

export class Store {
  constructor(dir) {
    this.dir = dir;
    this.note = '';
    this.spared = { folder: '', time: 0, day: '', rev: -1, error: '' };
    try { Object.assign(this.spared, JSON.parse(fs.readFileSync(path.join(dir, 'second-backup.json'), 'utf8'))); } catch { /* none made yet */ }
    this.line = Promise.resolve();
    this.file = path.join(dir, 'data.json');
    fs.mkdirSync(path.join(dir, 'backups'), { recursive: true });
    if (fs.existsSync(this.file)) {
      const got = parse(fs.readFileSync(this.file, 'utf8')) || this.rescue();
      if (got.d !== got.raw) fs.copyFileSync(this.file, path.join(dir, 'backups', 'one-screen-version.json'));
      this.data = got.d;
    } else this.data = empty();
  }

  // The saved file is damaged: put it aside and go back to the newest copy that still opens, here or in the second folder.
  rescue() {
    const dir = path.join(this.dir, 'backups');
    const newest = (from, kind) => {
      let names = []; try { names = fs.readdirSync(from).filter(x => kind.test(x)).sort().reverse(); } catch { /* not there */ }
      for (const n of names) { try { const got = parse(fs.readFileSync(path.join(from, n), 'utf8')); if (got) return { ...got, file: path.join(from, n), day: n.match(/\d{4}-\d\d-\d\d/)[0] }; } catch { /* try an older one */ } }
      return null;
    };
    let best = newest(dir, DAY); const to = this.spared.folder || best?.d.settings.backup, spare = to && newest(to, SPARE);
    if (spare && !(best?.d.rev >= spare.d.rev)) best = spare;
    if (!best) throw new Error(`${this.file} is damaged, and there is no good copy in ${dir}.`);
    fs.copyFileSync(this.file, path.join(dir, `damaged-${stamp()}.json`));
    fs.copyFileSync(best.file, this.file);
    this.note = `Your saved file was damaged, maybe by a power cut. Kaha opened its copy from ${show(best.day, { day: 'numeric', month: 'long' })}. Anything newer is missing.`;
    console.log(this.note);
    return best;
  }

  // Puts today's copy in another folder, for example one that Google Drive keeps online, and keeps the last 30 there.
  copyTo(folder) {
    return this.line = this.line.catch(() => {}).then(async () => {
      if (!path.isAbsolute(folder) || !(await fsp.stat(folder).catch(() => null))?.isDirectory()) throw new Error('That folder was not found on this PC.');
      const { data } = this, file = path.join(folder, `kaha-${day()}.json`);
      try {
        // A copy that is further ahead, for example from your old PC, is put aside and never written over.
        const old = parse(await fsp.readFile(file, 'utf8').catch(() => ''));
        if (old && old.d.rev > data.rev) await fsp.rename(file, file.replace('.json', `-kept-${stamp()}.json`));
        const f = await fsp.open(file + '.tmp', 'w');
        try { await f.writeFile(JSON.stringify(data, null, 1)); await f.sync().catch(() => {}); } finally { await f.close(); }
        await fsp.rename(file + '.tmp', file);
        for (const x of (await fsp.readdir(folder)).filter(n => SPARE.test(n)).sort().slice(0, -KEEP)) await fsp.rm(path.join(folder, x));
      } catch { throw new Error('Kaha could not save in that folder.'); }
      this.spared = { folder, time: Date.now(), day: day(), rev: data.rev, error: '' };
      write(path.join(this.dir, 'second-backup.json'), JSON.stringify(this.spared));
    });
  }
  // Runs every minute and copies when something changed or a new day began. A folder that was missing gets its copy once it is back.
  async spare() {
    const to = this.data.settings.backup, s = this.spared.folder === to ? this.spared : { folder: to, time: 0, day: '', rev: -1, error: '' };
    if (!to || this.copying || (!s.error && s.day === day() && s.rev === this.data.rev)) return;
    this.copying = true;
    try { await this.copyTo(to); } catch (e) { if (s.error !== e.message) console.log('Second backup: ' + e.message); this.spared = { ...s, error: e.message }; }
    this.copying = false;
  }

  // Returns false when another tab saved first. Restoring a backup keeps a copy of what it replaces.
  save(sent, restoring = false) {
    const next = older(sent);
    if (!valid(next)) throw new Error('That data is not in the right shape.');
    if (next.rev !== this.data.rev) return false;
    if (restoring && fs.existsSync(this.file)) fs.copyFileSync(this.file, path.join(this.dir, 'backups', `before-restore-${stamp()}.json`));
    const copy = path.join(this.dir, 'backups', `${day()}.json`);
    if (fs.existsSync(this.file) && !fs.existsSync(copy)) {
      fs.copyFileSync(this.file, copy);
      const all = fs.readdirSync(path.dirname(copy)).filter(f => DAY.test(f)).sort();
      all.slice(0, -KEEP).forEach(f => fs.rmSync(path.join(path.dirname(copy), f)));
    }
    const saved = { ...next, rev: next.rev + 1 };
    write(this.file, JSON.stringify(saved, null, 1));
    this.data = saved;
    return true;
  }
}
