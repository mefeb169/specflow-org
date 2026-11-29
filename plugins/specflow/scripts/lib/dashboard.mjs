// Progress dashboard: a read-only HTML view of the workspace, written by the CLI and the Stop hook (never by an AI).
// Files go to .specflow/cache/dashboard/: index.html (static) and data.js (window.SPECFLOW_DASHBOARD = {...}).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GATE_STAGE, stageIdx } from './lifecycle.mjs';
import { openBlockers, depsStatus, parseTasks, requiredGates } from './gates.mjs';
import { nextAction, ranking } from './render.mjs';
import { frameworkVersion } from './runtime.mjs';
import { currentMilestone, dashboardCfg, paths, posix, specDirAbs } from './state.mjs';

const TEMPLATE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'dashboard.html');
const ACTIVE_FROM = stageIdx('specified');
const ACTIVE_TO = stageIdx('accepted');
export const isActive = (f) => !f.dropped && stageIdx(f.stage) >= ACTIVE_FROM && stageIdx(f.stage) <= ACTIVE_TO;

export const dashboardDir = (ctx) => path.join(paths(ctx.root).cache, 'dashboard');
const lastAt = (f) => f.history[f.history.length - 1]?.at || null;

/** Builds the data object. Pure: reads state and tasks.md only, no writes, no git calls. */
export function buildDashboardData(ctx) {
  const bl = ctx.backlog;
  const title = (id) => bl.features.find((x) => x.id === id)?.title || '';
  const items = bl.features.map((f) => {
    const active = isActive(f);
    const tasks = active ? safe(() => parseTasks(ctx, f)) : null;
    const perRepo = {};
    for (const t of tasks || []) {
      const r = (perRepo[t.repo || '-'] ||= { total: 0, done: 0 });
      r.total++;
      if (t.done) r.done++;
    }
    const pendingGates = f.dropped ? [] : requiredGates(ctx, f).filter((g) => !f.gates[g]);
    return {
      id: f.id, title: f.title, summary: f.summary || '', value: f.value || '', kind: f.kind, priority: f.priority, mvp: !!f.mvp, risk: f.risk,
      stage: f.stage, lane: f.lane, parent: f.parent, milestone: f.milestone, tags: f.tags, repos: f.repos, branches: f.branches,
      blocked: openBlockers(f).length > 0 || depsStatus(ctx, f).length > 0, held_by: depsStatus(ctx, f), pending_gates: pendingGates,
      next: nextAction(ctx, f), dropped: !!f.dropped,
      tasks: tasks ? { done: tasks.filter((t) => t.done).length, total: tasks.length, per_repo: perRepo } : null,
      task_list: active && tasks ? tasks.map((t) => ({ id: t.id, done: t.done, repo: t.repo, text: t.text.replace(/\[(repo|model):[^\]]*\]/g, '').replace(/\s+/g, ' ').trim() })) : null,
      rework: { open: f.rework.find((r) => !r.closed_at)?.n ?? null, total: f.rework.length },
      delivery: Object.fromEntries(Object.entries(f.delivery || {}).map(([r, d]) => [r, { url: d.pr_url, state: d.pr_state }])),
      spec_dir: f.spec_dir, updated_at: lastAt(f),
    };
  });
  const waiting = [];
  for (const f of bl.features) {
    if (f.dropped || openBlockers(f).length) continue;
    for (const g of requiredGates(ctx, f)) {
      if (!f.gates[g] && GATE_STAGE[g] === f.stage) waiting.push({ kind: 'gate', id: f.id, title: f.title, text: `Approve the ${g} gate for "${f.title}"`, command: `specflow gate approve ${f.id} ${g}` });
    }
  }
  for (const q of bl.questions.filter((x) => x.status === 'open' && x.to === 'user')) {
    waiting.push({ kind: 'question', id: q.feature, title: q.feature ? title(q.feature) : '', text: q.text, command: `specflow question answer ${q.id} "<answer>"`, qid: q.id });
  }
  const activity = [];
  for (const f of bl.features) for (const h of f.history) activity.push({ at: h.at, id: f.id, title: f.title, event: h.event, detail: h.detail });
  for (const d of ctx.memory.decisions || []) activity.push({ at: d.at, id: d.scope && d.scope !== 'workspace' ? d.scope : null, title: d.scope ? title(d.scope) : '', event: 'decision', detail: `${d.question} -> ${d.answer}` });
  activity.sort((a, b) => String(b.at).localeCompare(String(a.at)));
  return {
    meta: {
      product: ctx.config.workspace?.name || path.basename(ctx.root), generated_at: new Date().toISOString(), specflow_version: frameworkVersion(),
      milestone: currentMilestone(ctx), focus: bl.focus ? { id: bl.focus, title: title(bl.focus) } : null, refresh_seconds: dashboardCfg(ctx).refresh_seconds,
    },
    items,
    waiting_on_you: waiting,
    questions: bl.questions.filter((q) => q.status === 'open').map((q) => ({ id: q.id, text: q.text, to: q.to, feature: q.feature, feature_title: q.feature ? title(q.feature) : '' })),
    blockers: bl.features.filter((f) => !f.dropped).flatMap((f) => openBlockers(f).map((b) => ({ item: f.id, title: f.title, id: b.id, kind: b.kind, text: b.text }))),
    briefs: (ctx.memory.briefs || []).slice(-20).reverse().map((b) => ({ id: b.id, role: b.role, text: b.text, status: b.status, report: b.report, summary: b.summary, for: b.for })),
    ready: ranking(ctx).ready.slice(0, 10),
    activity: activity.slice(0, 70),
  };
}

function safe(fn) { try { return fn(); } catch { return null; } }

/** Writes data.js (atomically) and index.html (when missing or from another framework version). Returns the index path. */
export function writeDashboard(ctx, { out } = {}) {
  const dir = out ? path.resolve(out) : dashboardDir(ctx);
  fs.mkdirSync(dir, { recursive: true });
  const data = path.join(dir, 'data.js');
  const tmp = `${data}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, `window.SPECFLOW_DASHBOARD = ${JSON.stringify(buildDashboardData(ctx)).replace(/</g, '\\u003c')};\n`);
  fs.renameSync(tmp, data);
  const index = path.join(dir, 'index.html');
  const html = fs.readFileSync(TEMPLATE, 'utf8').replace('__SPECFLOW_VERSION__', frameworkVersion());
  let cur = null;
  try { cur = fs.readFileSync(index, 'utf8'); } catch { /* missing */ }
  if (cur !== html) fs.writeFileSync(index, html);
  return index;
}

/** True when data.js is missing or older than backlog, memory, or the task/spec/plan files of active items. */
export function dashboardStale(ctx) {
  const data = path.join(dashboardDir(ctx), 'data.js');
  let at;
  try { at = fs.statSync(data).mtimeMs; } catch { return true; }
  const p = paths(ctx.root);
  const files = [p.backlog, p.memory, p.config];
  for (const f of ctx.backlog.features.filter(isActive)) {
    const d = specDirAbs(ctx, f);
    if (d) for (const n of ['tasks.md', 'spec.md', 'plan.md']) files.push(path.join(d, n));
  }
  return files.some((f) => { try { return fs.statSync(f).mtimeMs > at; } catch { return false; } });
}

export const dashboardRel = (ctx) => posix(path.relative(ctx.root, path.join(dashboardDir(ctx), 'index.html')));
