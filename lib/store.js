// Saves everything in one JSON file, with one backup copy per day.
import fs from 'node:fs';
import path from 'node:path';

const LISTS = ['tasks', 'dates', 'goals', 'ideas', 'trail', 'spent'];

export const empty = () => ({
  v: 2, rev: 0,
  now: null,      // the one thing: { id, title, from, away, homes, asked }
  tasks: [],      // things you can pick. col 2 means done
  ideas: [],      // { id, text, at, state: asleep | kept | gone }
  trail: [],      // what you were on and for how long
  dates: [], spent: [], goals: [], posts: {}, vault: null,
  settings: { folder: '', docs: '', platforms: ['TikTok', 'Facebook', 'YouTube'] },
});

export function valid(d) {
  const obj = x => x && typeof x === 'object' && !Array.isArray(x);
  return obj(d) && LISTS.every(k => Array.isArray(d[k]) && d[k].every(x => obj(x) && typeof x.id === 'string'))
    && (d.now === null || (obj(d.now) && typeof d.now.id === 'string' && Number.isFinite(d.now.from) && Array.isArray(d.now.homes)))
    && obj(d.posts) && obj(d.settings)
    && (d.vault == null || (obj(d.vault) && ['salt', 'iv', 'ct'].every(k => typeof d.vault[k] === 'string')))
    && typeof d.settings.folder === 'string' && Array.isArray(d.settings.platforms) && (d.settings.docs == null || typeof d.settings.docs === 'string');
}

// Moves data from the first version (boards and tabs) into this one. Safe to run again.
export function upgrade(d) {
  const first = d && typeof d === 'object' && d.v === undefined && Array.isArray(d.projects) && Array.isArray(d.tasks) && Array.isArray(d.ideas);
  if (!first) return d;   // already new, or not ours: valid() decides
  const base = empty(), o = { ...base, ...d, v: 2, settings: { ...base.settings, ...d.settings } };
  o.tasks = d.tasks.filter(t => t && t.col < 3).map(t => ({ ...t, col: t.col === 2 ? 2 : 0 }));
  o.ideas = d.ideas.map(i => ({ ...i, at: i.at || 0, state: { Rough: 'asleep', Good: 'kept', Dropped: 'gone' }[i.state] || 'asleep' }));
  for (const i of o.ideas) if (i.state === 'kept') o.tasks.push({ id: 'k' + i.id, title: i.text, col: 0 });
  return o;
}

export class Store {
  constructor(dir) {
    this.dir = dir;
    this.file = path.join(dir, 'data.json');
    fs.mkdirSync(path.join(dir, 'backups'), { recursive: true });
    if (fs.existsSync(this.file)) {
      const old = JSON.parse(fs.readFileSync(this.file, 'utf8')), d = upgrade(old), keep = path.join(dir, 'backups', 'first-version.json');
      if (old !== d && !fs.existsSync(keep)) fs.copyFileSync(this.file, keep);
      if (!valid(d)) throw new Error(`${this.file} is damaged. Copy a file from ${path.join(dir, 'backups')} over it.`);
      this.data = d;
    } else this.data = empty();
  }

  // Returns false when another tab saved first.
  save(raw) {
    const next = upgrade(raw);
    if (!valid(next)) throw new Error('That data is not in the right shape.');
    if (next.rev !== this.data.rev) return false;
    const day = new Date().toLocaleDateString('en-CA');
    const copy = path.join(this.dir, 'backups', `${day}.json`);
    if (fs.existsSync(this.file) && !fs.existsSync(copy)) {
      fs.copyFileSync(this.file, copy);
      const all = fs.readdirSync(path.dirname(copy)).filter(f => /^\d{4}-\d\d-\d\d\.json$/.test(f)).sort();
      all.slice(0, -30).forEach(f => fs.rmSync(path.join(path.dirname(copy), f)));
    }
    const saved = { ...next, rev: next.rev + 1 };
    fs.writeFileSync(this.file + '.tmp', JSON.stringify(saved, null, 1));
    fs.renameSync(this.file + '.tmp', this.file);
    this.data = saved;
    return true;
  }
}
