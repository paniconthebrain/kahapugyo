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
});
test('store saves, refuses old copies and bad data', () => {
  const dir = tmp(), s = new Store(dir);
  assert.ok(s.save({ ...empty(), ideas: [{ id: 'a' }] })); assert.equal(s.data.rev, 1);
  assert.equal(s.save({ ...empty() }), false); assert.throws(() => s.save({ rev: 1 }));
  assert.equal(new Store(dir).data.ideas[0].id, 'a');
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
  } finally { app.close(); }
});

test('reads data saved by the one-screen version', () => {
  const d = { v: 2, rev: 9, now: { id: 'a', title: 'A', from: 1, away: 0, homes: [], asked: 1 }, tasks: [{ id: 'a', title: 'A', col: 1 }, { id: 'k2', title: 'good', col: 0 }, { id: 'n', title: 'kept later', col: 0 }, { id: 'b', title: 'B', col: 2, doneOn: '2027-01-01' }], ideas: [{ id: '1', text: 'sleeping', at: 5, state: 'asleep' }, { id: '2', text: 'good', state: 'kept' }, { id: '3', text: 'kept later', state: 'kept' }, { id: '4', text: 'no', state: 'gone' }], trail: [{ id: 'a' }], spent: [{ id: 's', what: 'petrol', amount: 500 }], dates: [{ id: 'd', title: 'net', date: '2027-01-05', repeat: 'day' }], goals: [], posts: { x: { TikTok: true } }, vault: null, settings: { folder: 'C:/p', platforms: ['TikTok'] } };
  const o = older(d); assert.ok(valid(o)); assert.equal(o.v, undefined); assert.equal(o.rev, 9); assert.equal(o.spent.length, 1);
  assert.deepEqual(o.tasks.map(t => [t.title, t.col, t.project]), [['A', 1, 'personal'], ['kept later', 0, 'personal'], ['B', 2, 'personal']]); assert.ok(o.tasks.every(t => /^\d{4}-\d\d-\d\d$/.test(t.week)));
  assert.deepEqual(o.ideas.map(i => [i.text, i.state]), [['sleeping', 'Rough'], ['good', 'Good'], ['no', 'Dropped']]); assert.equal(older(o), o); assert.ok(falls(o.dates[0], '2027-01-09'));
});
