import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeFixture, cli, w } from './make-fixture.mjs';

const ok = (r) => { assert.equal(r.code, 0, r.err || r.out); return r; };
const bad = (r, re) => { assert.notEqual(r.code, 0, r.out); if (re) assert.match(r.err + r.out, re); return r; };
const j = (root, ...a) => JSON.parse(ok(cli(root, ...a, '--json')).out);
const cfgPath = (root) => path.join(root, '.specflow', 'config.json');
const readCfg = (root) => JSON.parse(fs.readFileSync(cfgPath(root), 'utf8'));
const patchCfg = (root, fn) => { const c = readCfg(root); fn(c); fs.writeFileSync(cfgPath(root), JSON.stringify(c, null, 2)); };

function setup() {
  const fx = makeFixture();
  ok(cli(fx.root, 'init'));
  ok(cli(fx.root, 'feature', 'add', '--title', 'ERP demo', '--summary', 'AC', '--value', 'v', '--repos', 'backend'));
  return fx;
}

test('BRF-1. brief add validates role, --for, --question, depth and sources; ids increase', () => {
  const fx = setup();
  bad(cli(fx.root, 'brief', 'add', '--role', 'builder', 'x'), /--role must be one of researcher, marketing/);
  bad(cli(fx.root, 'brief', 'add', '--role', 'researcher', 'x', '--for', 'F-99'), /unknown work item F-99/);
  bad(cli(fx.root, 'brief', 'add', '--role', 'researcher', 'x', '--question', 'Q-9'), /unknown question Q-9/);
  bad(cli(fx.root, 'brief', 'add', '--role', 'researcher', 'x', '--depth', 'huge'), /--depth must be one of/);
  w(path.join(fx.root, 'sales', 'notes.md'), 'notes');
  ok(cli(fx.root, 'brief', 'add', '--role', 'researcher', 'local source', '--sources', 'sales/notes.md'));
  bad(cli(fx.root, 'brief', 'add', '--role', 'researcher', 'x', '--sources', 'not-a-url'), /neither an http\(s\) URL nor a file/);
  const b1 = j(fx.root, 'brief', 'add', '--role', 'researcher', 'Features of School Mentor', '--for', 'F-001', '--sources', 'https://schoolmentor.ai');
  const b2 = j(fx.root, 'brief', 'add', '--role', 'marketing', 'Pitch for schools');
  assert.deepEqual([b1.id, b2.id], ['B-2', 'B-3']);
  assert.equal(b1.depth, 'standard');
  assert.equal(j(fx.root, 'brief', 'list', '--open').length, 3);
  ok(cli(fx.root, 'validate'));
  // bare `brief` is still the session brief
  assert.match(ok(cli(fx.root, 'brief')).out, /specflow|Focus|F-001|backlog/i);
  fx.cleanup();
});

test('BRF-2. dispatch B-n returns the researcher packet with output path, closing command and sources', () => {
  const fx = setup();
  ok(cli(fx.root, 'brief', 'add', '--role', 'researcher', 'Features of School Mentor', '--for', 'F-001', '--depth', 'deep', '--sources', 'https://schoolmentor.ai'));
  const d = j(fx.root, 'dispatch', 'B-1');
  assert.equal(d.role, 'researcher');
  assert.equal(d.agent, 'specflow:researcher');
  assert.equal(d.model, 'opus');
  assert.match(d.prompt, /^specflow dispatch: role researcher\. B-1 /);
  assert.match(d.prompt, /Write to: research\/B-1-features-of-school-mentor\.md/);
  assert.match(d.prompt, /specflow brief done B-1 --report research\/B-1-features-of-school-mentor\.md/);
  assert.match(d.prompt, /https:\/\/schoolmentor\.ai/);
  assert.ok(d.prompt.length < 1700);
  // quick depth runs on sonnet
  ok(cli(fx.root, 'brief', 'add', '--role', 'researcher', 'Small check', '--depth', 'quick'));
  assert.equal(j(fx.root, 'dispatch', 'B-2').model, 'sonnet');
  bad(cli(fx.root, 'dispatch', 'B-1', '--repo', 'backend'), /one role and no repo/);
  fx.cleanup();
});

test('BRF-3. marketing is on by default (0.14.0) and gets its agent; off, its brief gets the PM fallback', () => {
  const fx = setup();
  ok(cli(fx.root, 'brief', 'add', '--role', 'marketing', 'Pitch for schools'));
  ok(cli(fx.root, 'team', 'set', 'marketing', '--enabled', 'false'));
  const off = j(fx.root, 'dispatch', 'B-1');
  assert.equal(off.role, 'pm');
  assert.equal(off.agent, null);
  assert.match(off.prompt, /marketing role is disabled/);
  ok(cli(fx.root, 'team', 'set', 'marketing', '--enabled', 'true'));
  const on = j(fx.root, 'dispatch', 'B-1');
  assert.equal(on.agent, 'specflow:marketing');
  assert.equal(on.model, 'sonnet');
  assert.match(on.prompt, /Write to: marketing\/B-1-pitch-for-schools\.md/);
  fx.cleanup();
});

test('BRF-4. brief done needs the report file; it answers a linked question as a decision', () => {
  const fx = setup();
  const q = j(fx.root, 'question', 'add', 'What does School Mentor offer?', '--feature', 'F-001', '--to', 'research');
  ok(cli(fx.root, 'brief', 'add', '--role', 'researcher', 'School Mentor features', '--for', 'F-001', '--question', q.id));
  bad(cli(fx.root, 'brief', 'done', 'B-1', '--report', 'research/missing.md', '--summary', 's'), /report file not found/);
  bad(cli(fx.root, 'brief', 'done', 'B-1', '--report', '../outside.md', '--summary', 's'), /inside the workspace/);
  w(path.join(fx.root, 'research', 'B-1-school-mentor-features.md'), '# report\n');
  const r = j(fx.root, 'brief', 'done', 'B-1', '--report', 'research/B-1-school-mentor-features.md', '--summary', '12 modules, no transport');
  assert.equal(r.brief.status, 'done');
  assert.equal(r.decision.by, 'research');
  const bq = JSON.parse(fs.readFileSync(path.join(fx.root, '.specflow', 'backlog.json'), 'utf8')).questions.find((x) => x.id === q.id);
  assert.equal(bq.status, 'answered');
  assert.equal(bq.by, 'research');
  assert.match(bq.answer, /12 modules.*research\/B-1-school-mentor-features\.md/);
  bad(cli(fx.root, 'brief', 'done', 'B-1', '--report', 'research/B-1-school-mentor-features.md', '--summary', 's'), /is done, not open/);
  bad(cli(fx.root, 'dispatch', 'B-1'), /is done: nothing to dispatch/);
  ok(cli(fx.root, 'brief', 'add', '--role', 'researcher', 'Other'));
  ok(cli(fx.root, 'brief', 'drop', 'B-2', '--reason', 'not needed'));
  assert.equal(j(fx.root, 'brief', 'show', 'B-2').status, 'dropped');
  ok(cli(fx.root, 'validate'));
  fx.cleanup();
});

test('BRF-5. a done report linked to F-1 is on the Research: line for product, not for builder', () => {
  const fx = setup();
  ok(cli(fx.root, 'brief', 'add', '--role', 'researcher', 'School Mentor features', '--for', 'F-001'));
  w(path.join(fx.root, 'research', 'r.md'), '# report\n');
  ok(cli(fx.root, 'brief', 'done', 'B-1', '--report', 'research/r.md', '--summary', 'modules and gaps'));
  const p = j(fx.root, 'dispatch', 'F-001', '--role', 'product');
  assert.match(p.prompt, /Research \(read first, extend rather than redo\): research\/r\.md \(modules and gaps\)/);
  const b = j(fx.root, 'dispatch', 'F-001', '--role', 'builder');
  assert.doesNotMatch(b.prompt, /Research \(/);
  assert.ok(p.prompt.length <= 1200);
  fx.cleanup();
});

test('BRF-6. dispatching an item with a brief role is refused with the brief hint', () => {
  const fx = setup();
  bad(cli(fx.root, 'dispatch', 'F-001', '--role', 'researcher'), /specflow brief add --role researcher --for F-001/);
  bad(cli(fx.root, 'dispatch', 'F-001', '--role', 'marketing'), /works on briefs/);
  fx.cleanup();
});

test('BRF-7. question --to research is accepted; an old config validates and fills the new defaults', () => {
  const fx = setup();
  ok(cli(fx.root, 'question', 'add', 'q?', '--to', 'research'));
  bad(cli(fx.root, 'question', 'add', 'q?', '--to', 'nobody'), /--to must be one of .*research/);
  patchCfg(fx.root, (c) => { delete c.briefs; if (c.team) { delete c.team.roles?.researcher; delete c.team.roles?.marketing; } });
  ok(cli(fx.root, 'validate'));
  const t = j(fx.root, 'team', 'show');
  const role = (n) => t.roles.find((r) => r.role === n);
  assert.equal(role('researcher').enabled, true);
  assert.equal(role('marketing').enabled, true);
  patchCfg(fx.root, (c) => { c.briefs = { researcher: { dir: '../out' } }; });
  bad(cli(fx.root, 'validate'), /briefs\.researcher\.dir must be a relative folder/);
  fx.cleanup();
});

test('BRF-8. setup: marketing on and the research folder change the config', () => {
  const fx = setup();
  const ans = path.join(fx.root, 'ans.json');
  fs.writeFileSync(ans, JSON.stringify({ 'roles.marketing': 'yes', 'briefs.research_dir': 'sales/findings/' }));
  ok(cli(fx.root, 'setup', 'apply', '--answers', ans));
  const c = readCfg(fx.root);
  assert.equal(c.team.roles.marketing.enabled, true);
  assert.equal(c.briefs.researcher.dir, 'sales/findings');
  ok(cli(fx.root, 'brief', 'add', '--role', 'researcher', 'Check'));
  assert.match(j(fx.root, 'dispatch', 'B-1').prompt, /Write to: sales\/findings\/B-1-check\.md/);
  fs.writeFileSync(ans, JSON.stringify({ 'briefs.research_dir': '/abs' }));
  bad(cli(fx.root, 'setup', 'apply', '--answers', ans), /relative folder/);
  fx.cleanup();
});

test('BRF-9. agents and skills exist: researcher has web tools, marketing has a shell for rendering (0.14.0), skills follow the role contract', () => {
  const root = path.resolve(import.meta.dirname || path.dirname(new URL(import.meta.url).pathname), '..', 'plugins', 'specflow');
  const read = (...p) => fs.readFileSync(path.join(root, ...p), 'utf8');
  const tools = (t) => t.match(/^tools: (.*)$/m)[1].split(',').map((s) => s.trim());
  assert.ok(tools(read('agents', 'researcher.md')).includes('WebSearch') && tools(read('agents', 'researcher.md')).includes('WebFetch'));
  assert.ok(tools(read('agents', 'marketing.md')).includes('Bash'));
  for (const n of ['product', 'architect', 'ux', 'builder', 'verifier']) assert.ok(!tools(read('agents', `${n}.md`)).includes('WebSearch'), n);
  for (const s of ['research', 'marketing']) {
    const t = read('skills', s, 'SKILL.md');
    let at = -1;
    for (const h of ['Purpose', 'Use when', 'Inputs (read first)', 'Outputs (artifacts)', 'Stages', 'May do autonomously', 'Requires approval', 'Must not', 'Handoff', 'Done when', 'Escalate when', 'When dispatched as a subagent']) {
      const i = t.indexOf(`## ${h}`);
      assert.ok(i > at, `${s}: heading ${h} missing or out of order`);
      at = i;
    }
  }
});
