// 0.14.0: fixes for a Sonnet main session as PM (measured on the 2026-11/12 workspace transcripts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeFixture, cli, hook, w } from './make-fixture.mjs';
import { agentModel } from '../plugins/specflow/scripts/lib/models.mjs';
import { findRoot } from '../plugins/specflow/scripts/lib/state.mjs';

const ok = (r) => { assert.equal(r.code, 0, r.err || r.out); return r; };
const bad = (r, re) => { assert.notEqual(r.code, 0, r.out); if (re) assert.match(r.err + r.out, re); return r; };
const j = (root, ...a) => JSON.parse(ok(cli(root, ...a, '--json')).out);
const cfgPath = (root) => path.join(root, '.specflow', 'config.json');
const patchCfg = (root, fn) => { const c = JSON.parse(fs.readFileSync(cfgPath(root), 'utf8')); fn(c); fs.writeFileSync(cfgPath(root), JSON.stringify(c, null, 2)); };
const bp = (root) => path.join(root, '.specflow', 'backlog.json');
const setStage = (root, stage) => { const b = JSON.parse(fs.readFileSync(bp(root), 'utf8')); b.features[0].stage = stage; fs.writeFileSync(bp(root), JSON.stringify(b)); };

function setup() {
  const fx = makeFixture();
  ok(cli(fx.root, 'init'));
  const id = ok(cli(fx.root, 'feature', 'add', '--title', 'Trips', '--summary', 'AC', '--value', 'v', '--repos', 'backend')).out.trim();
  return { ...fx, id };
}

test('SPM-1. agentModel: full ids become the Agent tool alias, inherit is omitted', () => {
  assert.equal(agentModel('claude-sonnet-5-5'), 'sonnet');
  assert.equal(agentModel('claude-opus-5-5'), 'opus');
  assert.equal(agentModel('claude-3-5-haiku-20241022'), 'haiku');
  assert.equal(agentModel('opus'), 'opus');
  assert.equal(agentModel('inherit'), null);
  assert.equal(agentModel(''), null);
});

test('SPM-2. dispatch packets carry an Agent-ready model even when config names a full id', () => {
  const fx = setup();
  patchCfg(fx.root, (c) => { c.team = { ...(c.team || {}), roles: { ...(c.team?.roles || {}), product: { enabled: true, model: 'claude-sonnet-5-5' } } }; });
  ok(cli(fx.root, 'validate'));
  assert.equal(j(fx.root, 'dispatch', fx.id).model, 'sonnet');
  fx.cleanup();
});

test('SPM-3. next action names a due gate only when it is required and open', () => {
  const fx = setup();
  const dir = path.join(fx.root, 'specs', '001-trips');
  w(path.join(dir, 'spec.md'), '# Spec\n');
  ok(cli(fx.root, 'feature', 'link', fx.id, 'specs/001-trips'));
  for (const s of ['defined', 'specified']) ok(cli(fx.root, 'stage', 'set', fx.id, s));
  assert.match(j(fx.root, 'status', fx.id).next, /present the spec gate/);
  ok(cli(fx.root, 'gate', 'approve', fx.id, 'spec'));
  const next = j(fx.root, 'status', fx.id).next;
  assert.doesNotMatch(next, /present/);
  assert.match(next, /speckit-plan/);
  fx.cleanup();
});

test('SPM-4. approving a gate early says which work comes first and not to force the stage', () => {
  const fx = setup();
  setStage(fx.root, 'verifying');
  bad(cli(fx.root, 'gate', 'approve', fx.id, 'acceptance'), /approved at stage "accepted".*First the work of "verifying".*specflow:verify.*not due yet/s);
  fx.cleanup();
});

test('SPM-5. waived evidence: needs a note, only for human checks, and satisfies the stage criteria', () => {
  const fx = setup();
  w(path.join(fx.root, 'specs', '001-trips', 'spec.md'), '# Spec\n');
  ok(cli(fx.root, 'feature', 'link', fx.id, 'specs/001-trips'));
  bad(cli(fx.root, 'evidence', 'add', fx.id, '--kind', 'review', '--result', 'waived'), /needs --note/);
  bad(cli(fx.root, 'evidence', 'add', fx.id, '--kind', 'test', '--result', 'waived', '--note', 'owner'), /cannot be waived/);
  bad(cli(fx.root, 'evidence', 'add', fx.id, '--kind', 'review', '--result', 'maybe'), /pass, fail or waived/);
  setStage(fx.root, 'released');
  bad(cli(fx.root, 'stage', 'set', fx.id, 'done'), /no post-release evidence/);
  ok(cli(fx.root, 'evidence', 'add', fx.id, '--kind', 'post-release', '--result', 'waived', '--note', 'owner: I checked it on prod'));
  // done also needs the release gate; the post-release criterion itself is now met
  const r = cli(fx.root, 'stage', 'set', fx.id, 'done');
  assert.doesNotMatch(r.err + r.out, /post-release/);
  fx.cleanup();
});

test('SPM-6. UserPromptSubmit hook: PM reminder on every prompt, not on slash commands, off by config', () => {
  const fx = setup();
  const r = hook('user-prompt', fx.root, { prompt: 'make a brochure for schools' });
  assert.equal(r.code, 0);
  assert.equal(r.json.hookSpecificOutput.hookEventName, 'UserPromptSubmit');
  assert.match(r.json.hookSpecificOutput.additionalContext, /specflow:flow.*No request is exempt.*brief add/s);
  assert.equal(hook('user-prompt', fx.root, { prompt: '/clear' }).out, '');
  patchCfg(fx.root, (c) => { c.session = { ...(c.session || {}), prompt_reminder: false }; });
  ok(cli(fx.root, 'validate'));
  assert.equal(hook('user-prompt', fx.root, { prompt: 'continue' }).out, '');
  patchCfg(fx.root, (c) => { c.session.prompt_reminder = 'yes'; });
  bad(cli(fx.root, 'validate'), /prompt_reminder must be true or false/);
  fx.cleanup();
});

test('SPM-7. outside a specflow workspace the prompt hook is silent', () => {
  const dir = fs.mkdtempSync(path.join(path.dirname(fs.realpathSync(process.cwd())), 'nows-'));
  try {
    const r = hook('user-prompt', dir, { prompt: 'hello' });
    assert.equal(r.code, 0);
    assert.equal(r.out, '');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('SPM-8. session brief and CLAUDE.md block name the real skill, specflow:flow', () => {
  const fx = setup();
  assert.match(ok(cli(fx.root, 'brief')).out, /specflow:flow/);
  assert.match(fs.readFileSync(path.join(fx.root, 'CLAUDE.md'), 'utf8'), /load the `specflow:flow` skill/);
  fx.cleanup();
});

test('SPM-9. Windows: the workspace root always has an upper-case drive letter', { skip: process.platform !== 'win32' }, () => {
  const fx = setup();
  const lower = fx.root.replace(/^([A-Z]):/, (_, c) => `${c.toLowerCase()}:`);
  assert.match(findRoot(lower), /^[A-Z]:/);
  fx.cleanup();
});
