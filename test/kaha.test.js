import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createApp } from '../server.js';
import { Store, empty, upgrade, valid } from '../lib/store.js';
import { scan, launch } from '../lib/posts.js';
import { activity, parse } from '../lib/claude.js';
import { falls, next, toBS, fromBS, add } from '../public/dates.js';
import { when, money, understand } from '../public/parse.js';
import * as W from '../public/way.js';
import * as vault from '../public/vault.js';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'kaha-'));
const J = (...l) => l.map(x => JSON.stringify(x)).join('\n') + '\n';

test('Nepali dates', () => {
  assert.deepEqual(toBS('2027-01-01'), { y: 2083, m: 8, d: 17, last: 30 });
  assert.deepEqual(toBS('2023-04-14'), { y: 2080, m: 0, d: 1, last: 31 });
  assert.equal(toBS('2020-01-01'), null); assert.equal(fromBS(2083, 9, 1), '2027-01-15'); assert.equal(fromBS(2083, 8, 31), '');
  for (let i = 0; i < 3600; i += 7) { const d = add('2023-04-14', i), b = toBS(d); assert.equal(fromBS(b.y, b.m, b.d), d); }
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
  assert.equal(s.save({ ...empty() }), false); assert.throws(() => s.save({ rev: 1 })); assert.throws(() => s.save({ rev: 1, v: 2, tasks: [] }));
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
  assert.equal(s.prompt, 'fix the login'); assert.equal(r.folders[0].asked, Date.parse('2027-01-01T05:00:00Z')); assert.deepEqual(s.agents, ['write tests']); assert.ok(s.live);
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

const T = '2027-01-01', at = (h, m = 0, d = 1) => new Date(2027, 0, d, h, m).getTime();
const mine = () => ({ ...empty() });

test('data from the first version moves over', () => {
  const old = { rev: 4, projects: [{ id: 'p', name: 'X' }], tasks: [{ id: 'a', title: 'A', col: 1 }, { id: 'b', title: 'B', col: 2 }, { id: 'c', title: 'C', col: 3 }], ideas: [{ id: '1', text: 'rough', state: 'Rough' }, { id: '2', text: 'good', state: 'Good' }, { id: '3', text: 'no', state: 'Dropped' }], dates: [], goals: [], posts: { x: { TikTok: true } }, today: {}, vault: { salt: 's', iv: 'i', ct: 'c' }, settings: { folder: 'C:/p', platforms: ['TikTok'] } };
  const d = upgrade(old); assert.ok(valid(d)); assert.equal(d.rev, 4);
  assert.deepEqual(d.tasks.map(t => [t.title, t.col]), [['A', 0], ['B', 2], ['good', 0]]); assert.deepEqual(d.ideas.map(i => i.state), ['asleep', 'kept', 'gone']);
  assert.equal(d.settings.folder, 'C:/p'); assert.equal(d.settings.docs, ''); assert.deepEqual(d.posts, old.posts); assert.deepEqual(d.vault, old.vault); assert.equal(upgrade(d), d);
  const dir = tmp(); fs.writeFileSync(path.join(dir, 'data.json'), JSON.stringify(old)); const s = new Store(dir); assert.equal(s.data.v, 2);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'backups', 'first-version.json'))).tasks.length, 3);
});
test('one thing at a time, and wandering', () => {
  const d = mine(); W.begin(d, { id: 'a', title: 'Book' }, at(9)); W.begin(d, { id: 'b', title: 'Strings' }, at(9, 40)); W.end(d, at(10), 'pugyo'); W.begin(d, { id: 'a', title: 'Book' }, at(10)); W.end(d, at(10, 30), 'pugyo'); W.begin(d, { id: 'c', title: 'Next' }, at(11));
  const r = W.day(d.trail, d.now, T, at(11, 10)); assert.deepEqual(r.segs.map(s => [s.title, s.off, s.end]), [['Book', false, 'left'], ['Strings', true, 'pugyo'], ['Book', false, 'pugyo'], ['Next', false, 'on']]);
  assert.deepEqual([r.on, r.off, r.times, r.open], [80, 20, 1, false]); assert.deepEqual(d.tasks.map(t => t.col), [1, 2, 2]);
  const e = mine(); W.begin(e, { id: 'a', title: 'A' }, at(9)); W.end(e, at(9) + 2e4, 'left'); assert.equal(e.trail.length, 0); assert.equal(e.tasks[0].col, 0);
});
test('away time is not counted', () => { assert.equal(W.mins({ from: at(9), away: 30 * 6e4 }, at(10)), 30); assert.equal(W.light(45), 1); assert.equal(W.say(72), '1 h 12 min'); assert.equal(W.say(60.4), '1 h'); });
test('ideas wait one night', () => {
  const i = t => [{ id: '1', at: t, state: 'asleep' }];
  assert.equal(W.waking(i(at(14)), at(23, 59)).length, 0); assert.equal(W.waking(i(at(23, 50)), at(0, 10, 2)).length, 0); assert.equal(W.waking(i(at(23, 50)), at(6, 0, 2)).length, 1);
  assert.equal(W.asleep(i(at(14)), at(15)).length, 1); assert.equal(W.waking(i(0), at(9)).length, 1);
});
test('notices another project, but only when you typed there', () => {
  const now = { from: 100, asked: 100, homes: ['/h'] }, f = (cwd, asked) => ({ cwd, asked, name: cwd });
  assert.equal(W.stray(now, [f('/h', 500), f('/air', 90)]), null); assert.equal(W.stray(now, [f('/h', 500), f('/air', 300)]).cwd, '/air'); assert.equal(W.stray({ ...now, homes: [] }, [f('/h', 200)]).first, true); assert.equal(W.stray(null, []), null);
  assert.deepEqual(W.homesFor('Garden Planner book section', [{ name: 'garden-planner', cwd: '/h' }, { name: 'other-app', cwd: '/a' }]), ['/h']); assert.deepEqual(W.homesFor('test the project', [{ name: 'my-project', cwd: '/m' }]), []);
});
test('understands dates and money', () => {
  const w = (t, r) => assert.deepEqual(when(t, T, '14:00'), r && { time: '', repeat: '', ...r });
  w('internet 5 jan every month', { title: 'internet', date: '2027-01-05', repeat: 'month' }); w('salary 1 magh every month', { title: 'salary', date: '2027-01-15', repeat: 'nepali' }); w('dentist bholi 3pm', { title: 'dentist', date: '2027-01-02', time: '15:00' });
  w('lunch 1 baje', { title: 'lunch', date: '2027-01-02', time: '13:00' }); w('call bank sunday', { title: 'call bank', date: '2027-01-03' }); w('trip 20 dec', { title: 'trip', date: '2027-12-20' }); w('sunday market app', null); w('visit 30 feb', null); w('do 20 push ups', null); w('5 jan', null);
  assert.deepEqual(money('petrol 500'), { what: 'petrol', amount: 500 }); assert.deepEqual(money('lunch rs. 1,250'), { what: 'lunch', amount: 1250 }); assert.deepEqual(money('rs 250 for tea'), { what: 'tea', amount: 250 });
  for (const t of ['chapter 12', 'add 60 chapters', 'make app 2000 users', 'iphone 15', '500', 'rs 500']) assert.equal(money(t), null, t);
});
test('Enter does the right thing first', () => {
  const c = { on: true, today: T, clock: '14:00', files: [{ name: 'Driving licence.pdf' }, { name: 'app-logo.png' }], folders: [{ name: 'garden-planner' }], tasks: [{ id: 't', title: 'Add the Book section' }] }, first = (t, o) => understand(t, { ...c, ...o })[0];
  assert.equal(first('make an app for dogs').do, 'sleep'); assert.equal(first('licence').do, 'open'); assert.equal(first('garden').do, 'continue'); assert.equal(first('posts').panel, 'posts'); assert.equal(first('passw').panel, 'passwords'); assert.equal(first('petrol 500').do, 'spent'); assert.equal(first('rent every month').do, 'date');
  const off = { on: false }; assert.equal(first('write the report', off).do, 'go'); assert.equal(first('book', off).do, 'task'); assert.equal(first('dentist 5 jan', off).do, 'date'); assert.equal(first('finish it today', off).do, 'go'); assert.equal(understand('  ', c).length, 0);
  const left = { on: false, left: true }; assert.deepEqual(understand('a brand new app', { ...c, ...left }).map(a => a.do), ['sleep', 'go']); assert.equal(first('book', left).do, 'task');
  assert.ok(understand('make an app logo that sings', c).every(a => a.do !== 'open'));
});
