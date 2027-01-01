// Reads Claude Code's own session logs on this PC. It never changes them.
import fs from 'node:fs';
import path from 'node:path';

const TAIL = 4 << 20, LIVE = 3 * 60e3;
const cache = new Map();

function tail(file, size) {
  const n = Math.min(size, TAIL), b = Buffer.alloc(n), fd = fs.openSync(file, 'r');
  try { fs.readSync(fd, b, 0, n, size - n); } finally { fs.closeSync(fd); }
  const s = b.toString('utf8');
  return size > n ? s.slice(s.indexOf('\n') + 1) : s;
}

function promptOf(o) {
  if (o.type !== 'user' || o.isMeta || o.isSidechain || o.isCompactSummary) return '';
  const c = o.message?.content;
  const text = typeof c === 'string' ? c
    : Array.isArray(c) ? c.filter(x => x?.type === 'text' && typeof x.text === 'string').map(x => x.text).join('\n') : '';
  const t = text.replace(/<(system-reminder|ide_[a-z_]+)>[\s\S]*?<\/\1>/g, '').trim();
  return /^(<(command-|local-command|bash-|task-notification)|Caveat:|\[Request interrupted)/.test(t) ? '' : t;
}

export function parse(text) {
  const r = { cwd: '', session: '', prompt: '', title: '', branch: '', time: 0, asked: 0, agents: [] }, open = new Map();
  for (const line of text.split('\n')) {
    let o; try { o = JSON.parse(line); } catch { continue; }
    if (!o || typeof o !== 'object') continue;
    if (typeof o.cwd === 'string' && !r.cwd) r.cwd = o.cwd;
    if (typeof o.sessionId === 'string') r.session = o.sessionId;
    if (typeof o.gitBranch === 'string') r.branch = o.gitBranch;
    if (o.timestamp) r.time = Math.max(r.time, Date.parse(o.timestamp) || 0);
    const title = o.type === 'custom-title' ? o.customTitle : o.type === 'ai-title' ? o.aiTitle : o.type === 'summary' ? o.summary : '';
    if (typeof title === 'string' && title) r.title = title;
    const p = promptOf(o); if (p) { r.prompt = p; r.asked = Date.parse(o.timestamp) || r.asked; }
    if (Array.isArray(o.message?.content) && !o.isSidechain) for (const c of o.message.content) {
      if (c?.type === 'tool_use' && (c.name === 'Agent' || c.name === 'Task')) open.set(c.id, String(c.input?.description || c.input?.subagent_type || 'Agent'));
      if (c?.type === 'tool_result') open.delete(c.tool_use_id);
    }
  }
  r.agents = [...open.values()];
  return r;
}

function read(file) {
  const st = fs.statSync(file), key = `${st.size}|${st.mtimeMs}`, old = cache.get(file);
  if (old?.key === key) return old.v;
  const v = { ...parse(tail(file, st.size)), mtime: st.mtimeMs };
  cache.set(file, { key, v });
  return v;
}

// Agents that keep their own log file while they run.
function agentFiles(dir, now) {
  let n = 0;
  try { for (const f of fs.readdirSync(dir)) if (/^agent-.*\.jsonl$/.test(f) && now - fs.statSync(path.join(dir, f)).mtimeMs < LIVE) n++; } catch { /* none */ }
  return n;
}

export function activity(root, now = Date.now()) {
  const byFolder = new Map();
  let dirs; try { dirs = fs.readdirSync(root, { withFileTypes: true }).filter(d => d.isDirectory()); } catch { return { found: false, folders: [] }; }
  for (const d of dirs) {
    const dir = path.join(root, d.name);
    let files; try {
      files = fs.readdirSync(dir).filter(f => f.endsWith('.jsonl') && !f.startsWith('agent-'))
        .map(f => ({ f: path.join(dir, f), t: fs.statSync(path.join(dir, f)).mtimeMs })).sort((a, b) => b.t - a.t);
    } catch { continue; }
    const sessions = [];
    for (const { f, t } of files) {
      const live = now - t < LIVE;
      if (!live && sessions.length) break;
      let s; try { s = read(f); } catch { continue; }
      if (!s.cwd || (!s.prompt && !live)) continue;
      const count = agentFiles(path.join(dir, path.basename(f, '.jsonl'), 'subagents'), now);
      sessions.push({ id: s.session || path.basename(f, '.jsonl'), cwd: s.cwd, title: s.title, prompt: s.prompt.slice(0, 600), branch: s.branch, time: s.time || t, asked: s.asked, live, agents: live ? s.agents : [], agentCount: live ? Math.max(count, s.agents.length) : 0 });
    }
    if (!sessions.length) continue;
    const cwd = sessions[0].cwd, old = byFolder.get(cwd);
    const all = [...(old?.sessions || []), ...sessions].sort((a, b) => b.time - a.time);
    byFolder.set(cwd, { cwd, name: cwd.split(/[\\/]/).filter(Boolean).pop() || cwd, time: all[0].time, asked: Math.max(...all.map(s => s.asked)), live: all.some(s => s.live), sessions: all });
  }
  return { found: true, folders: [...byFolder.values()].sort((a, b) => b.time - a.time) };
}
