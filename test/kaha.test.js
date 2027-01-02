import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createApp } from '../server.js';
import { Store, empty, older, valid } from '../lib/store.js';
import { scan, launch } from '../lib/posts.js';
import { activity, parse } from '../lib/claude.js';
import { weekOf, falls, next, toBS, add } from '../public/dates.js';
import * as vault from '../public/vault.js';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'kaha-'));
const J = (...l) => l.map(x => JSON.stringify(x)).join('\n') + '\n';

test('weeks run Saturday to Friday', () => {
  assert.equal(weekOf('2027-01-01'), '2026-12-26');
  assert.equal(weekOf('2027-01-02'), '2027-01-02');
  assert.equal(weekOf('2027-01-08'), '2027-01-02');
});
test('Nepali dates', () => {
  assert.deepEqual(toBS('2027-01-01'), { y: 2083, m: 8, d: 17, last: 30 });
  assert.deepEqual(toBS('2023-04-14'), { y: 2080, m: 0, d: 1, last: 31 });
  assert.equal(toBS('2020-01-01'), null);
});
test('repeats', () => {
  const m = { date: '2027-01-31', repeat: 'month' };
  assert.ok(falls(m, '2027-02-28')); assert.ok(!falls(m, '2027-03-28')); assert.ok(falls(m, '2027-03-31')); assert.ok(falls(m, '2027-04-30'));
  assert.ok(falls({ date: '2024-02-29', repeat: 'year' }, '2027-02-28')); assert.ok(!falls({ date: '2024-02-29', repeat: 'year' }, '2028-02-28'));
  const n = { date: '2027-01-01', repeat: 'nepali' };
  let hits = 0; for (let i = 0; i < 365; i++) if (falls(n, add('2027-01-01', i))) { hits++; assert.equal(toBS(add('2027-01-01', i)).d, 17); } assert.equal(hits, 12);
});
test('next due date, late ones stay', () => {
  assert.equal(next({ date: '2026-12-30', done: [] }, '2027-01-01'), '2026-12-30');
  assert.equal(next({ date: '2026-12-30', done: ['2026-12-30'] }, '2027-01-01'), null);
  assert.equal(next({ date: '2026-12-05', repeat: 'month', done: ['2026-12-05'] }, '2027-01-01'), '2027-01-05');
  const w = { date: '2026-11-06', repeat: 'week', done: [] };
  assert.equal(next(w, '2027-01-02'), '2027-01-01'); assert.equal(next(w, '2027-01-07'), '2027-01-01'); assert.equal(next(w, '2027-01-08'), '2027-01-08');
  assert.equal(next({ ...w, done: ['2027-01-01'] }, '2027-01-02'), '2027-01-08'); assert.equal(next({ date: '2026-12-01', repeat: 'day', done: [] }, '2027-01-02'), '2027-01-02');
});
test('store saves, refuses old copies and bad data', () => {
  const dir = tmp(), s = new Store(dir);
  assert.ok(s.save({ ...empty(), ideas: [{ id: 'a' }] })); assert.equal(s.data.rev, 1);
  assert.equal(s.save({ ...empty() }), false); assert.throws(() => s.save({ rev: 1 }));
  assert.equal(new Store(dir).data.ideas[0].id, 'a');
});
test('a damaged file opens the newest good copy, and nothing is thrown away', () => {
  const dir = tmp(), file = path.join(dir, 'data.json'), old = path.join(dir, 'backups'), copy = (day, name) => fs.writeFileSync(path.join(old, day + '.json'), JSON.stringify({ ...empty(), rev: 5, ideas: [{ id: name }] }));
  new Store(dir).save(empty()); fs.rmSync(old, { recursive: true }); fs.mkdirSync(old); fs.writeFileSync(file, '{"rev": 9, "tasks": [');
  assert.throws(() => new Store(dir), /no good copy/); assert.equal(fs.readFileSync(file, 'utf8'), '{"rev": 9, "tasks": [');
  copy('2027-01-02', 'older'); copy('2027-01-03', 'newer'); fs.writeFileSync(path.join(old, '2027-01-04.json'), Buffer.alloc(50));
  const s = new Store(dir); assert.equal(s.data.ideas[0].id, 'newer'); assert.match(s.note, /3 January/);
  assert.ok(fs.readdirSync(old).some(f => /^damaged-/.test(f) && fs.readFileSync(path.join(old, f), 'utf8') === '{"rev": 9, "tasks": ['));
  assert.ok(s.save({ ...s.data, goals: [{ id: 'g' }] })); const again = new Store(dir); assert.equal(again.note, ''); assert.equal(again.data.goals[0].id, 'g');
});
test('restoring keeps a copy of what it replaces', () => {
  const dir = tmp(), s = new Store(dir); s.save({ ...empty(), ideas: [{ id: 'today' }] }); s.save({ ...s.data, goals: [{ id: 'later today' }] });
  assert.ok(s.save({ ...empty(), rev: s.data.rev }, true)); assert.equal(s.data.ideas.length, 0);
  const kept = fs.readdirSync(path.join(dir, 'backups')).find(f => /^before-restore-[\d-]+\.json$/.test(f)); assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'backups', kept), 'utf8')).goals[0].id, 'later today');
});
test('second backup: one copy a day in the other folder, the last 30, never over a newer one', async () => {
  const dir = tmp(), to = tmp(), s = new Store(dir), names = () => fs.readdirSync(to).sort(), day = new Date().toLocaleDateString('en-CA'), now = `kaha-${day}.json`, at = n => JSON.parse(fs.readFileSync(path.join(to, n), 'utf8'));
  s.save({ ...empty(), ideas: [{ id: 'a' }] }); await s.spare(); assert.deepEqual(names(), []);
  await assert.rejects(s.copyTo(path.join(to, 'nope')), /not found/); await assert.rejects(s.copyTo('.'), /not found/);
  for (let i = 1; i <= 31; i++) fs.writeFileSync(path.join(to, `kaha-2020-01-${String(i).padStart(2, '0')}.json`), '{}');
  fs.writeFileSync(path.join(to, 'kaha-backup-2020-01-01.json'), 'mine'); fs.writeFileSync(path.join(to, 'notes.txt'), 'mine');
  s.save({ ...s.data, settings: { ...s.data.settings, backup: to } }); await s.spare();
  assert.equal(at(now).ideas[0].id, 'a'); assert.equal(names().filter(n => /^kaha-\d/.test(n)).length, 30); assert.ok(names().includes('notes.txt') && names().includes('kaha-backup-2020-01-01.json') && !names().includes('kaha-2020-01-01.json'));
  s.save({ ...s.data, goals: [{ id: 'g' }] }); await s.spare(); assert.equal(at(now).goals[0].id, 'g');
  const t = new Store(dir); assert.equal(t.spared.rev, s.data.rev); assert.ok(t.spared.time > 0);
  await new Store(tmp()).copyTo(to); assert.equal(at(names().find(n => n.includes('-kept-'))).goals[0].id, 'g'); assert.equal(at(now).goals.length, 0);
  fs.rmSync(to, { recursive: true }); s.save({ ...s.data, ideas: [] }); await s.spare(); assert.match(s.spared.error, /not found/); assert.ok(s.spared.time > 0);
  fs.mkdirSync(to); await s.spare(); assert.equal(s.spared.error, ''); assert.deepEqual(names(), [now]);
});
test('a damaged file also looks in the second folder', async () => {
  const dir = tmp(), to = tmp(), s = new Store(dir), base = { ...empty(), settings: { ...empty().settings, backup: to } };
  s.save(base); s.save({ ...s.data, ideas: [{ id: 'morning' }] }); s.save({ ...s.data, ideas: [{ id: 'evening' }] }); await s.spare();
  const broken = () => fs.writeFileSync(path.join(dir, 'data.json'), '{"rev"'); broken(); assert.equal(new Store(dir).data.ideas[0].id, 'evening');
  broken(); fs.rmSync(path.join(dir, 'backups'), { recursive: true }); assert.equal(new Store(dir).data.ideas[0].id, 'evening');
});
test('renamed post keeps its id, edited post does not', () => {
  const d = tmp(); fs.writeFileSync(path.join(d, 'a.mp4'), 'video one'); fs.writeFileSync(path.join(d, 'run.exe'), 'x');
  const [a] = scan(d).posts; assert.equal(scan(d).posts.length, 1);
  fs.mkdirSync(path.join(d, 'sub')); fs.renameSync(path.join(d, 'a.mp4'), path.join(d, 'sub', 'b.mp4'));
  assert.equal(scan(d).posts[0].id, a.id);
  fs.writeFileSync(path.join(d, 'sub', 'b.mp4'), 'video two'); assert.notEqual(scan(d).posts[0].id, a.id);
});
test('Windows commands', () => {
  assert.deepEqual(launch('C:\\My Posts\\a.mp4', 'reveal', 'win32').args, ['/select,"C:\\My Posts\\a.mp4"']);
  assert.deepEqual(launch('C:\\My Posts\\a.mp4', 'open', 'win32').args, ['"C:\\My Posts\\a.mp4"']);
});
test('reads Claude Code logs', () => {
  const root = tmp(), dir = path.join(root, 'C--code-app'); fs.mkdirSync(path.join(dir, 's1', 'subagents'), { recursive: true });
  const base = { cwd: 'C:\\code\\app', sessionId: 's1', gitBranch: 'main', timestamp: '2027-01-01T05:00:00Z' };
  fs.writeFileSync(path.join(dir, 's1.jsonl'), J({ ...base, type: 'user', message: { content: 'fix the login' } },
    { ...base, type: 'assistant', message: { content: [{ type: 'tool_use', id: 't1', name: 'Agent', input: { description: 'write tests' } }, { type: 'tool_use', id: 't2', name: 'Task', input: { description: 'old' } }] } },
    { ...base, type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't2', content: 'ok' }] } },
    { ...base, type: 'user', message: { content: '<command-name>/clear</command-name>' } }) + '{broken');
  const r = activity(root); assert.equal(r.folders[0].name, 'app'); const s = r.folders[0].sessions[0];
  assert.equal(s.prompt, 'fix the login'); assert.deepEqual(s.agents, ['write tests']); assert.ok(s.live);
  assert.equal(activity(root, Date.now() + 36e5).folders[0].live, false);
  assert.equal(activity(path.join(root, 'nope')).found, false); assert.equal(parse('').prompt, '');
});
test('locked tab: round trip, wrong password, changed text', async () => {
  const k = await vault.create('four random words here'), v = await vault.seal(k, [{ id: '1', secret: 'hunter-äé' }]);
  assert.ok(!JSON.stringify(v).includes('hunter'));
  const o = await vault.unlock('four random words here', v); assert.equal(o.items[0].secret, 'hunter-äé');
  await assert.rejects(vault.unlock('wrong', v));
  await assert.rejects(vault.unlock('four random words here', { ...v, ct: (v.ct[0] === 'A' ? 'B' : 'A') + v.ct.slice(1) }));
  const newer = await vault.seal(k, [{ id: '1' }, { id: '2' }]); assert.equal((await vault.again(o.lock, newer)).length, 2); assert.equal(o.ct, v.ct);
  await assert.rejects(vault.again(o.lock, await vault.seal(await vault.create('another master here'), []))); await assert.rejects(vault.again(o.lock, null));
  assert.notEqual((await vault.seal(k, [])).iv, v.iv); assert.equal(vault.password().length, 20);
});
test('server blocks other sites and streams video', async () => {
  const dir = tmp(), posts = tmp(), ran = []; fs.writeFileSync(path.join(posts, 'a.mp4'), '0123456789');
  const app = createApp({ dir, logs: tmp(), runner: async c => ran.push(c) }); await new Promise(r => app.listen(0, '127.0.0.1', r)); const port = app.address().port;
  const call = (p, o = {}) => new Promise((ok, bad) => { const r = http.request({ port, host: '127.0.0.1', path: p, method: o.method, headers: { 'X-Kaha': '1', ...o.headers } }, x => { let b = ''; x.on('data', c => b += c); x.on('end', () => ok({ code: x.statusCode, b })); }); r.on('error', bad); r.end(o.body); });
  try {
    assert.equal((await call('/api/data', { headers: { Host: 'evil.com' } })).code, 403);
    assert.equal((await call('/api/data', { headers: { 'X-Kaha': '' } })).code, 403);
    assert.equal((await call('/../server.js')).code, 404);
    const d = JSON.parse((await call('/api/data')).b); d.settings.folder = posts;
    assert.equal((await call('/api/data', { method: 'PUT', body: JSON.stringify(d) })).code, 200);
    assert.equal((await call('/api/data', { method: 'PUT', body: JSON.stringify(d) })).code, 409);
    const p = JSON.parse((await call('/api/posts')).b).posts[0]; assert.ok(!('file' in p));
    const m = await call('/media/' + p.id, { headers: { Range: 'bytes=2-4' } }); assert.deepEqual([m.code, m.b], [206, '234']);
    assert.equal((await call('/api/reveal/' + p.id, { method: 'POST' })).code, 200); assert.equal(ran.length, 1);
    assert.equal((await call('/api/open/' + '0'.repeat(40), { method: 'POST' })).code, 404);
    const to = tmp(), copy = (folder, headers) => call('/api/backup', { method: 'POST', body: JSON.stringify({ folder }), headers });
    assert.equal((await copy(to, { 'X-Kaha': '' })).code, 403); assert.equal((await copy('/no/such/folder')).code, 400); assert.equal((await copy(to)).code, 200); assert.equal(fs.readdirSync(to).length, 1);
    assert.ok(JSON.parse((await call('/api/backup')).b).time > 0);
  } finally { app.close(); }
});

test('reads data saved by the one-screen version', () => {
  const d = { v: 2, rev: 9, now: { id: 'a', title: 'A', from: 1, away: 0, homes: [], asked: 1 }, tasks: [{ id: 'a', title: 'A', col: 1 }, { id: 'k2', title: 'good', col: 0 }, { id: 'n', title: 'kept later', col: 0 }, { id: 'b', title: 'B', col: 2, doneOn: '2027-01-01' }], ideas: [{ id: '1', text: 'sleeping', at: 5, state: 'asleep' }, { id: '2', text: 'good', state: 'kept' }, { id: '3', text: 'kept later', state: 'kept' }, { id: '4', text: 'no', state: 'gone' }], trail: [{ id: 'a' }], spent: [{ id: 's', what: 'petrol', amount: 500 }], dates: [{ id: 'd', title: 'net', date: '2027-01-05', repeat: 'day' }], goals: [], posts: { x: { TikTok: true } }, vault: null, settings: { folder: 'C:/p', platforms: ['TikTok'] } };
  const o = older(d); assert.ok(valid(o)); assert.equal(o.v, undefined); assert.equal(o.rev, 9); assert.equal(o.spent.length, 1);
  assert.deepEqual(o.tasks.map(t => [t.title, t.col, t.project]), [['A', 1, 'personal'], ['kept later', 0, 'personal'], ['B', 2, 'personal']]); assert.ok(o.tasks.every(t => /^\d{4}-\d\d-\d\d$/.test(t.week)));
  assert.deepEqual(o.ideas.map(i => [i.text, i.state]), [['sleeping', 'Rough'], ['good', 'Good'], ['no', 'Dropped']]); assert.equal(older(o), o); assert.ok(falls(o.dates[0], '2027-01-09'));
});
