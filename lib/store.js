// Saves everything in one JSON file, with one backup copy per day.
import fs from 'node:fs';
import path from 'node:path';

const LISTS = ['projects', 'tasks', 'dates', 'goals', 'ideas'];

export const empty = () => ({
  rev: 0,
  projects: [{ id: 'personal', name: 'Personal', color: 'pink', next: '', folders: [] }],
  tasks: [], dates: [], goals: [], ideas: [], posts: {}, vault: null,
  today: { date: '', task: '' },
  settings: { folder: '', docs: '', platforms: ['TikTok', 'Facebook', 'YouTube'] },
});

export function valid(d) {
  const obj = x => x && typeof x === 'object' && !Array.isArray(x);
  return obj(d) && LISTS.every(k => Array.isArray(d[k]) && d[k].every(x => obj(x) && typeof x.id === 'string'))
    && obj(d.posts) && obj(d.today) && obj(d.settings)
    && (d.vault == null || (obj(d.vault) && ['salt', 'iv', 'ct'].every(k => typeof d.vault[k] === 'string')))
    && typeof d.settings.folder === 'string' && Array.isArray(d.settings.platforms) && (d.settings.docs == null || typeof d.settings.docs === 'string');
}

export class Store {
  constructor(dir) {
    this.dir = dir;
    this.file = path.join(dir, 'data.json');
    fs.mkdirSync(path.join(dir, 'backups'), { recursive: true });
    if (fs.existsSync(this.file)) {
      const d = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      if (!valid(d)) throw new Error(`${this.file} is damaged. Copy a file from ${path.join(dir, 'backups')} over it.`);
      this.data = d;
    } else this.data = empty();
  }

  // Returns false when another tab saved first.
  save(next) {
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
