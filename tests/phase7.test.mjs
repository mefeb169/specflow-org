// 0.11.0: progress dashboard (data builder, automatic regeneration, page, readable CLI text).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { makeFixture, cli, hook } from './make-fixture.mjs';

const ok = (r) => { assert.equal(r.code, 0, r.err || r.out); return r; };
const j = (root, ...a) => JSON.parse(ok(cli(root, ...a, '--json')).out);
const blPath = (root) => path.join(root, '.specflow', 'backlog.json');
const patchItem = (root, id, fn) => {
  const b = JSON.parse(fs.readFileSync(blPath(root), 'utf8'));
  const f = b.features.find((x) => x.id === id);
  if (typeof fn === 'function') fn(f); else Object.assign(f, fn);
  fs.writeFileSync(blPath(root), JSON.stringify(b));
};
const dashDir = (root) => path.join(root, '.specflow', 'cache', 'dashboard');
const readData = (root) => {
  const sandbox = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(dashDir(root), 'data.js'), 'utf8'), sandbox);
  return JSON.parse(JSON.stringify(sandbox.window.SPECFLOW_DASHBOARD));
};

function setup() {
  const fx = makeFixture();
  ok(cli(fx.root, 'init'));
  ok(cli(fx.root, 'repo', 'set', 'frontend', '--ui', 'false'));
  ok(cli(fx.root, 'repo', 'set', 'backend', '--ui', 'false'));
  fs.mkdirSync(path.join(fx.root, 'specs', '001-x'), { recursive: true });
  fs.writeFileSync(path.join(fx.root, 'specs', '001-x', 'tasks.md'), '- [x] T001 [repo:backend] Add model\n- [ ] T002 [repo:frontend] [model:haiku] Add page\n');
  const a = ok(cli(fx.root, 'feature', 'add', '--title', 'Login flow', '--summary', 'Users sign in', '--value', 'v', '--repos', 'backend,frontend')).out.trim();
  const b = ok(cli(fx.root, 'feature', 'add', '--title', 'Reports', '--summary', 'Monthly reports', '--value', 'v', '--repos', 'backend')).out.trim();
  patchItem(fx.root, a, { stage: 'implementing', spec_dir: 'specs/001-x' });
  return { fx, a, b };
}

test('P7-1. a command that saves state writes the dashboard; a read-only command does not', () => {
  const { fx } = setup();
  assert.ok(fs.existsSync(path.join(dashDir(fx.root), 'data.js')), 'feature add regenerated it');
  assert.ok(fs.existsSync(path.join(dashDir(fx.root), 'index.html')));
  fs.rmSync(dashDir(fx.root), { recursive: true });
  ok(cli(fx.root, 'status'));
  assert.ok(!fs.existsSync(dashDir(fx.root)), 'status is read-only');
});

test('P7-2. data: titles, task lists only for active items, waiting_on_you, newest-first activity', () => {
  const { fx, a, b } = setup();
  ok(cli(fx.root, 'question', 'add', 'Which SSO provider?', '--feature', a, '--to', 'user'));
  ok(cli(fx.root, 'decision', 'add', 'Use cookies?', 'yes', '--feature', a));
  patchItem(fx.root, b, { stage: 'specified' });
  ok(cli(fx.root, 'dashboard'));
  const d = readData(fx.root);
  const A = d.items.find((i) => i.id === a);
  assert.equal(A.title, 'Login flow');
  assert.deepEqual(A.tasks, { done: 1, total: 2, per_repo: { backend: { total: 1, done: 1 }, frontend: { total: 1, done: 0 } } });
  assert.equal(A.task_list.length, 2);
  assert.ok(!A.task_list[1].text.includes('[repo:'), 'tags are stripped');
  assert.equal(d.items.find((i) => i.id === b).task_list, null, 'no tasks.md');
  assert.ok(d.waiting_on_you.some((w) => w.kind === 'gate' && w.id === b && /Reports/.test(w.text) && w.command === `specflow gate approve ${b} spec`));
  assert.ok(d.waiting_on_you.some((w) => w.kind === 'question' && w.title === 'Login flow'));
  const times = d.activity.map((x) => x.at);
  assert.deepEqual(times, [...times].sort().reverse());
  assert.ok(d.activity.some((x) => x.event === 'decision' && x.title === 'Login flow'));
  assert.ok(d.activity.length <= 70);
});

test('P7-3. blocked and dropped items are flagged', () => {
  const { fx, a, b } = setup();
  ok(cli(fx.root, 'blocker', 'add', a, 'Waiting on API keys'));
  ok(cli(fx.root, 'feature', 'drop', b, '--reason', 'out of scope'));
  const d = readData(fx.root);
  assert.equal(d.items.find((i) => i.id === a).blocked, true);
  assert.equal(d.blockers.length, 1);
  assert.equal(d.items.find((i) => i.id === b).dropped, true);
});

test('P7-4. dashboard.enabled false stops automatic regeneration, the command still works', () => {
  const { fx } = setup();
  const cfg = path.join(fx.root, '.specflow', 'config.json');
  const c = JSON.parse(fs.readFileSync(cfg, 'utf8'));
  c.dashboard = { enabled: false };
  fs.writeFileSync(cfg, JSON.stringify(c));
  fs.rmSync(dashDir(fx.root), { recursive: true });
  ok(cli(fx.root, 'feature', 'add', '--title', 'Another', '--summary', 's', '--value', 'v', '--repos', 'backend'));
  assert.ok(!fs.existsSync(dashDir(fx.root)));
  const r = j(fx.root, 'dashboard');
  assert.ok(fs.existsSync(r.path));
});

test('P7-5. --json output is unchanged by the dashboard (no extra output)', () => {
  const { fx } = setup();
  const r = ok(cli(fx.root, 'feature', 'add', '--title', 'Json check', '--summary', 's', '--value', 'v', '--repos', 'backend', '--json'));
  assert.doesNotThrow(() => JSON.parse(r.out));
  assert.equal(r.err, '');
});

test('P7-6. Stop hook regenerates after a tasks.md tick and prints nothing', () => {
  const { fx } = setup();
  ok(cli(fx.root, 'dashboard'));
  const data = path.join(dashDir(fx.root), 'data.js');
  const tasks = path.join(fx.root, 'specs', '001-x', 'tasks.md');
  const old = new Date(Date.now() - 60000);
  fs.utimesSync(data, old, old); // pretend data.js was written a minute ago
  fs.writeFileSync(tasks, '- [x] T001 [repo:backend] Add model\n- [x] T002 [repo:frontend] Add page\n');
  const r = hook('stop', fx.root, { session_id: 's-x' });
  assert.equal(r.out.trim(), '');
  assert.equal(readData(fx.root).items.find((i) => i.tasks)?.tasks.done, 2);
  const before = fs.statSync(data).mtimeMs; // a fresh dashboard is not rewritten
  hook('stop', fx.root, { session_id: 's-x' });
  assert.equal(fs.statSync(data).mtimeMs, before);
});

test('P7-7. index.html is rewritten on a framework version change; the page makes no external requests', () => {
  const { fx } = setup();
  const index = path.join(dashDir(fx.root), 'index.html');
  const html = fs.readFileSync(index, 'utf8');
  assert.match(html, /name="specflow-version" content="\d+\.\d+\.\d+"/);
  assert.ok(!/https?:\/\//.test(html), 'no URLs');
  fs.writeFileSync(index, html.replace(/content="[\d.]+"/, 'content="0.0.1"'));
  ok(cli(fx.root, 'dashboard'));
  assert.equal(fs.readFileSync(index, 'utf8'), html);
});

test('P7-8. titles appear next to ids in question list text, JSON keeps bare ids, brief names the page', () => {
  const { fx, a } = setup();
  ok(cli(fx.root, 'question', 'add', 'Which SSO?', '--feature', a, '--to', 'user'));
  assert.match(ok(cli(fx.root, 'question', 'list')).out, /Login flow/);
  assert.equal(j(fx.root, 'question', 'list')[0].feature, a);
  assert.ok(ok(cli(fx.root, 'brief')).out.includes('Progress page: .specflow/cache/dashboard/index.html'));
});

test('P7-9. the CLI help lists the dashboard command', () => {
  const { fx } = setup();
  assert.match(ok(cli(fx.root, 'help')).out, /dashboard \[--open\]/);
});
