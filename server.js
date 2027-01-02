import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Store } from './lib/store.js';
import { scan, launch, run, TYPES } from './lib/posts.js';
import { activity } from './lib/claude.js';

const PUBLIC = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public');
const PAGES = { '/': ['index.html', 'text/html; charset=utf-8'], '/app.js': ['app.js', 'text/javascript; charset=utf-8'], '/dates.js': ['dates.js', 'text/javascript; charset=utf-8'], '/vault.js': ['vault.js', 'text/javascript; charset=utf-8'], '/style.css': ['style.css', 'text/css; charset=utf-8'], '/icons.js': ['icons.js', 'text/javascript; charset=utf-8'], '/onest.woff2': ['onest.woff2', 'font/woff2'] };
PAGES['/vollkorn.woff2'] = ['vollkorn.woff2', 'font/woff2'];

export function createApp({ dir, logs, runner = run }) {
  const store = new Store(dir);
  let files = new Map(), docs = new Map();
  const rescan = () => { const r = scan(store.data.settings.folder); files = new Map(r.posts.map(p => [p.id, p])); return { posts: r.posts.map(({ file, ...p }) => p), error: r.error }; };
  const redocs = () => { const r = scan(store.data.settings.docs || '', true); docs = new Map(r.posts.map(p => [p.id, p])); return { docs: r.posts.map(({ file, ...p }) => p), error: r.error }; };

  return http.createServer(async (req, res) => {
    const send = (code, body) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(body)); };
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    try {
      // Only this PC, and only this page, may talk to Kaha.
      if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host || '')) return send(403, { error: 'Not allowed' });
      const url = new URL(req.url, 'http://localhost'), p = url.pathname;
      if (req.method === 'GET' && Object.hasOwn(PAGES, p)) {
        res.writeHead(200, { 'Content-Type': PAGES[p][1], 'Cache-Control': 'no-cache' });
        return res.end(fs.readFileSync(path.join(PUBLIC, PAGES[p][0])));
      }
      if (req.method === 'GET' && p.startsWith('/media/')) {
        const f = files.get(p.slice(7)) || (rescan(), files.get(p.slice(7)));
        return f ? media(req, res, f.file) : send(404, { error: 'File not found' });
      }
      if (req.headers['x-kaha'] !== '1') return send(403, { error: 'Not allowed' });
      if (req.method === 'GET' && p === '/api/data') { if (store.note) res.setHeader('X-Kaha-Note', encodeURIComponent(store.note)); return send(200, store.data); }
      if (req.method === 'GET' && p === '/api/posts') return send(200, rescan());
      if (req.method === 'GET' && p === '/api/docs') return send(200, redocs());
      if (req.method === 'GET' && p === '/api/activity') return send(200, activity(logs));
      if (req.method === 'PUT' && p === '/api/data') {
        let body; try { body = JSON.parse(await read(req)); } catch { return send(400, { error: 'Could not read that.' }); }
        try { return store.save(body, req.headers['x-kaha-restore'] === '1') ? send(200, store.data) : send(409, store.data); } catch (e) { return send(400, { error: e.message }); }
      }
      if (req.method === 'GET' && p === '/api/backup') return send(200, store.spared);
      if (req.method === 'POST' && p === '/api/backup') {
        let to; try { to = String(JSON.parse(await read(req)).folder); } catch { return send(400, { error: 'Could not read that.' }); }
        try { await store.copyTo(to); return send(200, store.spared); } catch (e) { return send(400, { error: e.message }); }
      }
      const m = p.match(/^\/api\/(open|reveal)\/([0-9a-f]{40})$/);
      if (req.method === 'POST' && m) {
        rescan(); redocs();
        const f = files.get(m[2]) || docs.get(m[2]);
        if (!f) return send(404, { error: 'That file is gone from the folder.' });
        await runner(launch(f.file, m[1]));
        return send(200, { ok: true });
      }
      send(404, { error: 'Not found' });
    } catch (e) { console.error(e); if (!res.headersSent) send(500, { error: 'Something went wrong. Check the Kaha window.' }); else res.destroy(); }
  }).on('listening', () => { store.spare(); setInterval(() => store.spare(), 6e4).unref(); });
}

function read(req) {
  return new Promise((ok, bad) => {
    const parts = []; let n = 0;
    req.on('data', c => { n += c.length; if (n > 2e7) { bad(new Error('Too big')); req.destroy(); } else parts.push(c); });
    req.on('end', () => ok(Buffer.concat(parts).toString('utf8'))); req.on('error', bad);
  });
}

function media(req, res, file) {
  const { size } = fs.statSync(file), h = { 'Content-Type': TYPES[path.extname(file).toLowerCase()], 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-cache' };
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  let a = 0, z = size - 1, code = 200;
  if (m && (m[1] || m[2])) {
    if (m[1]) { a = +m[1]; if (m[2]) z = Math.min(z, +m[2]); } else a = Math.max(0, size - +m[2]);
    if (a > z) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }); return res.end(); }
    code = 206; h['Content-Range'] = `bytes ${a}-${z}/${size}`;
  }
  h['Content-Length'] = Math.max(0, z - a + 1);
  res.writeHead(code, h);
  if (!size) return res.end();
  const s = fs.createReadStream(file, { start: a, end: z });
  s.on('error', () => res.destroy()); res.on('close', () => s.destroy()); s.pipe(res);
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  const port = +process.env.PORT || 4545, url = `http://localhost:${port}`;
  const browse = () => { if (process.argv.includes('--open')) run(process.platform === 'win32' ? { cmd: 'explorer.exe', args: [url] } : { cmd: process.platform === 'darwin' ? 'open' : 'xdg-open', args: [url] }).catch(() => {}); };
  const app = createApp({
    dir: process.env.KAHA_DIR || path.join(os.homedir(), '.kaha'),
    logs: path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'projects'),
  });
  app.on('error', e => { if (e.code === 'EADDRINUSE') { console.log(`Kaha looks like it is already running: ${url}`); browse(); } else throw e; });
  app.listen(port, '127.0.0.1', () => { console.log(`Kaha is running at ${url}\nKeep this window open. Close it to stop Kaha.`); browse(); });
}
