// Lists videos and images in the posts folder. A file is known by its content,
// so renaming or moving it keeps its yes/no marks.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';

export const TYPES = {
  '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm', '.m4v': 'video/mp4',
  '.mkv': 'video/x-matroska', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png',
  '.gif': 'image/gif', '.webp': 'image/webp',
};
export const DOCS = new Set(['.pdf', '.doc', '.docx', '.xls', '.xlsx', '.csv', '.ppt', '.pptx', '.txt', '.md', '.odt', '.jpg', '.jpeg', '.png', '.webp']);
const CHUNK = 1 << 20, MAX = 3000;
const seen = new Map();

function fingerprint(file, st) {
  const key = `${file}|${st.size}|${st.mtimeMs}`;
  if (seen.has(key)) return seen.get(key);
  const h = crypto.createHash('sha1').update(String(st.size)), fd = fs.openSync(file, 'r');
  try {
    const b = Buffer.alloc(Math.min(CHUNK, st.size));
    for (const at of new Set([0, Math.floor((st.size - b.length) / 2), st.size - b.length])) h.update(b.subarray(0, fs.readSync(fd, b, 0, b.length, at)));
  } finally { fs.closeSync(fd); }
  const id = h.digest('hex');
  seen.set(key, id);
  return id;
}

export function scan(folder, docs = false) {
  if (!folder) return { posts: [], error: '' };
  const out = new Map(), todo = [folder];
  try { if (!fs.statSync(folder).isDirectory()) throw 0; } catch { return { posts: [], error: 'That folder was not found on this PC.' }; }
  while (todo.length && out.size < MAX) {
    const dir = todo.pop();
    let list = [];
    try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
    for (const e of list) {
      const file = path.join(dir, e.name), ext = path.extname(e.name).toLowerCase();
      if (e.name.startsWith('.')) continue;
      if (e.isDirectory()) { if (e.name !== 'node_modules') todo.push(file); continue; }
      if (!e.isFile() || !(docs ? DOCS.has(ext) : TYPES[ext])) continue;
      try {
        const st = fs.statSync(file), id = docs ? crypto.createHash('sha1').update('doc:' + file).digest('hex') : fingerprint(file, st);
        if (!out.has(id)) out.set(id, { id, name: e.name, sub: path.relative(folder, dir), kind: docs ? ext.slice(1).toUpperCase() : TYPES[ext].split('/')[0], time: st.mtimeMs, file });
      } catch { /* still being copied or locked: picked up next time */ }
    }
  }
  return { posts: [...out.values()].sort((a, b) => b.time - a.time), error: '' };
}

export function launch(file, how, platform = process.platform) {
  let cmd, args, opt = {};
  if (platform === 'win32') {
    cmd = 'explorer.exe';
    args = [how === 'reveal' ? `/select,"${file}"` : `"${file}"`];
    opt = { windowsVerbatimArguments: true };
  } else if (platform === 'darwin') { cmd = 'open'; args = how === 'reveal' ? ['-R', file] : [file]; }
  else { cmd = 'xdg-open'; args = [how === 'reveal' ? path.dirname(file) : file]; }
  return { cmd, args, opt };
}

export const run = ({ cmd, args, opt }) => new Promise((ok, bad) => {
  const c = spawn(cmd, args, { ...opt, detached: true, stdio: 'ignore' });
  c.once('error', bad);
  c.once('spawn', () => { c.unref(); ok(); });
});
