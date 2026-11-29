import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeFixture, cli, sh, w } from './make-fixture.mjs';

const bl = (root) => path.join(root, '.specflow', 'backlog.json');
const readBacklog = (root) => JSON.parse(fs.readFileSync(bl(root), 'utf8'));
const patchBacklog = (root, fn) => { const b = readBacklog(root); fn(b); fs.writeFileSync(bl(root), JSON.stringify(b)); };
const ok = (r) => { assert.equal(r.code, 0, r.err || r.out); return r; };
const bad = (r, re) => { assert.notEqual(r.code, 0, r.out); if (re) assert.match(r.err + r.out, re); return r; };
const evPath = (root) => path.join(root, 'specs', '001-x', 'verification.md');
const evCount = (root) => (fs.existsSync(evPath(root)) ? (fs.readFileSync(evPath(root), 'utf8').match(/^### /gm) || []).length : 0);

/** One feature F-001 on repos, branch 001-x recorded and checked out; then the repo is moved to "other". */
function setup({ both = false, record = true } = {}) {
  const fx = makeFixture();
  ok(cli(fx.root, 'init'));
  const repos = both ? ['backend', 'frontend'] : ['backend'];
  ok(cli(fx.root, 'feature', 'add', '--title', 'Thing', '--summary', 'AC', '--value', 'v', '--repos', repos.join(',')));
  w(path.join(fx.root, 'specs', '001-x', 'spec.md'), '# spec\n');
  for (const r of repos) sh(fx[r === 'backend' ? 'be' : 'fe'], 'git', ['switch', '-q', '-c', '001-x']);
  patchBacklog(fx.root, (b) => {
    const f = b.features[0];
    f.stage = 'implementing'; f.spec_dir = 'specs/001-x';
    if (record) f.branches = Object.fromEntries(repos.map((r) => [r, '001-x']));
  });
  for (const r of repos) ok(cli(fx.root, 'repo', 'set', r, '--confirm'));
  const away = (dir) => sh(dir, 'git', ['switch', '-q', '-c', 'other']);
  return { fx, away };
}

test('BR-1. verify run refuses on the wrong branch, writes no evidence, prints the switch command', () => {
  const { fx, away } = setup();
  away(fx.be);
  const r = bad(cli(fx.root, 'verify', 'run', 'F-001', '--repo', 'backend'), /on branch "other", the item's branch is "001-x"/);
  assert.match(r.err, /switch 001-x/);
  assert.equal(evCount(fx.root), 0);
  sh(fx.be, 'git', ['switch', '-q', '001-x']);
  ok(cli(fx.root, 'verify', 'run', 'F-001', '--repo', 'backend'));
  assert.equal(evCount(fx.root), 1);
  assert.match(fs.readFileSync(evPath(fx.root), 'utf8'), /- branch: 001-x/);
  fx.cleanup();
});

test('BR-2. evidence add --repo and dispatch refuse the same way', () => {
  const { fx, away } = setup();
  away(fx.be);
  bad(cli(fx.root, 'evidence', 'add', 'F-001', '--kind', 'test', '--repo', 'backend', '--result', 'pass'), /the item's branch is "001-x"/);
  assert.equal(evCount(fx.root), 0);
  bad(cli(fx.root, 'dispatch', 'F-001', '--repo', 'backend'), /the item's branch is "001-x"/);
  // evidence without --repo (a review, say) is not tied to a checkout
  ok(cli(fx.root, 'evidence', 'add', 'F-001', '--kind', 'review', '--result', 'pass'));
  sh(fx.be, 'git', ['switch', '-q', '001-x']);
  ok(cli(fx.root, 'dispatch', 'F-001', '--repo', 'backend'));
  fx.cleanup();
});

test('BR-3. no recorded branch: verify run and dispatch behave as before', () => {
  const { fx, away } = setup({ record: false });
  away(fx.be);
  ok(cli(fx.root, 'verify', 'run', 'F-001', '--repo', 'backend'));
  ok(cli(fx.root, 'dispatch', 'F-001', '--repo', 'backend'));
  fx.cleanup();
});

test('BR-4. evidence from another branch is stale even at the same SHA; old entries without a branch pass', () => {
  const { fx } = setup();
  ok(cli(fx.root, 'verify', 'run', 'F-001', '--repo', 'backend'));
  ok(cli(fx.root, 'evidence', 'add', 'F-001', '--kind', 'review', '--result', 'pass'));
  patchBacklog(fx.root, (b) => { b.features[0].stage = 'verifying'; });
  const mirror = path.join(fx.root, '.specflow', 'cache', 'evidence', 'F-001.jsonl');
  const set = (fn) => fs.writeFileSync(mirror, fs.readFileSync(mirror, 'utf8').split('\n').filter(Boolean).map((l) => JSON.stringify(fn(JSON.parse(l)))).join('\n') + '\n');
  // evidence recorded on a different branch than the item's
  set((e) => (e.kind === 'test' ? { ...e, branch: 'someone-else' } : e));
  bad(cli(fx.root, 'stage', 'set', 'F-001', 'accepted'), /was recorded on branch someone-else, the item's branch is 001-x/);
  // an entry with no branch field (written before 0.12.0) is judged by SHA only
  set((e) => { const { branch, ...rest } = e; return rest; });
  ok(cli(fx.root, 'stage', 'set', 'F-001', 'accepted'));
  fx.cleanup();
});

test('BR-5. a lead covering two repos: dispatch names the repo on the wrong branch', () => {
  const { fx, away } = setup({ both: true });
  ok(cli(fx.root, 'team', 'lead', 'add', 'all', '--repos', 'backend,frontend'));
  away(fx.fe);
  bad(cli(fx.root, 'dispatch', 'F-001'), /F-001 frontend: on branch "other"/);
  sh(fx.fe, 'git', ['switch', '-q', '001-x']);
  ok(cli(fx.root, 'dispatch', 'F-001'));
  fx.cleanup();
});
