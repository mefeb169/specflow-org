// Briefs: work that ends in a document (research, pitch, notes), not in code. A brief has no stage, gate or branch.
// Records live in memory.json (`briefs`). Deterministic, no AI; saving is the caller's job.
import fs from 'node:fs';
import path from 'node:path';
import { UserError, now, posix } from './state.mjs';
import { BRIEF_ROLES, ROLE_AGENT, briefsCfg, teamCfg } from './team.mjs';
import { ROLE_TIERS, TIERS, agentModel } from './models.mjs';
import { handoffRel } from './state.mjs';

export const BRIEF_DEPTHS = ['quick', 'standard', 'deep'];
export const BRIEF_STATUSES = ['open', 'done', 'dropped'];
const DEPTH_LEVEL = { quick: 'low', standard: 'medium', deep: 'high' };
const SOURCES_BY_DEPTH = { quick: 'about 5 sources', standard: 'about 12 sources', deep: '20 or more sources' };
const cut = (s, n) => (String(s).length > n ? `${String(s).slice(0, n - 3)}...` : String(s));
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'brief';

export const briefList = (ctx) => (ctx.memory.briefs ||= []);
export const isBriefId = (id) => /^B-\d+$/.test(String(id));

export function getBrief(ctx, id) {
  const b = briefList(ctx).find((x) => x.id === id);
  if (!b) throw new UserError(`unknown brief ${id}. List them with \`specflow brief list\`.`);
  return b;
}

/** Folder the role's output goes to, relative to the workspace root (posix). */
export const briefDir = (ctx, role) => String(briefsCfg(ctx)[role].dir).replace(/\\/g, '/').replace(/\/+$/, '');

/** Where the role should write the report for this brief. */
export const briefOutput = (ctx, b) => `${briefDir(ctx, b.role)}/${b.id}-${slug(b.text)}.md`;

export function addBrief(ctx, { role, text, depth, forIds, question, sources }) {
  if (!BRIEF_ROLES.includes(role)) throw new UserError(`--role must be one of ${BRIEF_ROLES.join(', ')} (briefs are for roles that produce documents)`);
  if (!BRIEF_DEPTHS.includes(depth)) throw new UserError(`--depth must be one of ${BRIEF_DEPTHS.join(', ')}`);
  for (const id of forIds) if (!ctx.backlog.features.some((f) => f.id === id)) throw new UserError(`--for: unknown work item ${id}`);
  if (question && !ctx.backlog.questions.some((q) => q.id === question)) throw new UserError(`--question: unknown question ${question}`);
  for (const s of sources) if (!/^https?:\/\/\S+$/.test(s) && !fs.existsSync(path.resolve(ctx.root, s))) throw new UserError(`--sources: "${s}" is neither an http(s) URL nor a file in the workspace`);
  const list = briefList(ctx);
  const n = list.reduce((m, x) => Math.max(m, parseInt(String(x.id).split('-')[1], 10) || 0), 0) + 1;
  const b = { id: `B-${n}`, role, text, depth, for: forIds, question: question || null, sources, status: 'open', report: null, summary: null, created_at: now(), updated_at: now() };
  list.push(b);
  return b;
}

/** Closes a brief with its report file; answers the linked question (logged as a decision by the caller's addDecision). */
export function finishBrief(ctx, b, { report, summary }) {
  if (b.status !== 'open') throw new UserError(`${b.id} is ${b.status}, not open`);
  const abs = path.resolve(ctx.root, report);
  const rel = path.relative(ctx.root, abs);
  if (rel.startsWith('..') || path.isAbsolute(rel)) throw new UserError(`--report must be inside the workspace (${ctx.root})`);
  if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) throw new UserError(`report file not found: ${report}`);
  b.status = 'done'; b.report = posix(rel); b.summary = summary; b.updated_at = now();
  return b;
}

/** Done researcher reports linked to a work item or its parent, newest first (at most `limit`). */
export function researchFor(ctx, f, limit = 3) {
  const ids = new Set([f.id, f.parent].filter(Boolean));
  return briefList(ctx)
    .filter((b) => b.status === 'done' && b.role === 'researcher' && b.report && b.for.some((id) => ids.has(id)))
    .sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)))
    .slice(0, limit);
}

/** The `Research:` line of an item packet; empty when there is nothing to read. */
export function researchLine(ctx, f) {
  const rs = researchFor(ctx, f);
  if (!rs.length) return '';
  return `Research (read first, extend rather than redo): ${rs.map((b) => `${b.report} (${cut(b.summary || b.text, 60)})`).join(' | ')}`;
}

function pickBriefModel(ctx, b) {
  const team = teamCfg(ctx);
  const ceiling = agentModel(team.roles[b.role].model);
  const want = ROLE_TIERS[b.role][DEPTH_LEVEL[b.depth]];
  const base = { ceiling, policy: team.model_policy, complexity: DEPTH_LEVEL[b.depth] };
  if (team.model_policy === 'fixed') return { ...base, model: ceiling, why: 'model_policy fixed' };
  if (TIERS.indexOf(ceiling) < 0) return { ...base, model: ceiling, why: `configured model ${ceiling} is not a tier` };
  const model = TIERS[Math.min(TIERS.indexOf(want), TIERS.indexOf(ceiling))];
  return { ...base, model, why: `depth ${b.depth}${model !== want ? ` (capped at ${ceiling})` : ''}` };
}

/** Dispatch packet for a brief: same shape as a work-item packet, no repo, branch or task card. */
export function dispatchBrief(ctx, b) {
  if (b.status !== 'open') throw new UserError(`${b.id} is ${b.status}: nothing to dispatch`);
  const team = teamCfg(ctx);
  const base = { id: b.id, requested_role: b.role, covered_by: null, enabled: team.roles[b.role].enabled, repo: null, repos_todo: [], questions: b.question ? [b.question] : [], brief: true };
  if (!team.roles[b.role].enabled) {
    const prompt = `The ${b.role} role is disabled and nothing covers it: the PM does ${b.id} itself ("${cut(b.text, 100)}"). Follow the ${b.role} skill, write the result to ${briefOutput(ctx, b)}, then run specflow brief done ${b.id} --report <path> --summary "<one line>".`;
    return { ...base, covered_by: 'pm', role: 'pm', agent: null, model: null, prompt };
  }
  const linked = b.for.map((id) => ctx.backlog.features.find((f) => f.id === id)).filter(Boolean);
  const out = briefOutput(ctx, b);
  const lines = [
    `specflow dispatch: role ${b.role}. ${b.id} "${cut(b.text, 70)}" (brief, depth ${b.depth}).`,
    `Brief: ${cut(b.text, 360)}`,
    b.sources.length ? `Must-check sources (the owner named them): ${b.sources.join(' ')}` : '',
    linked.length ? `For: ${linked.map((f) => `${f.id} "${cut(f.title, 40)}" [${f.stage}]`).join('; ')}` : '',
    b.role === 'researcher' ? `Scope: ${SOURCES_BY_DEPTH[b.depth]}.` : '',
    'Read first: .specflow/product.md, .specflow/workspace-map.md.',
    ...linked.map((f) => researchLine(ctx, f)).filter(Boolean).slice(0, 1),
    `Write to: ${out}`,
    `When done: specflow brief done ${b.id} --report ${out} --summary "<one line>"`,
    b.question ? `This answers ${b.question}; \`brief done\` records the answer.` : '',
    `Handoff: ${linked[0] ? handoffRel(ctx, linked[0]) : '(none)'}`,
    `PM update level: ${team.communication}.`,
  ].filter(Boolean);
  const tail = 'Follow the subagent contract in your agent definition.';
  const prompt = `${cut(lines.join('\n'), 1500 - tail.length - 1)}\n${tail}`;
  const m = pickBriefModel(ctx, b);
  return { ...base, role: b.role, agent: ROLE_AGENT[b.role], model: m.model, model_ceiling: m.ceiling, complexity: m.complexity, model_reason: m.why, output: out, prompt };
}

export function validateBriefs(ctx) {
  const e = [];
  const raw = ctx.config.briefs || {};
  for (const r of Object.keys(raw)) {
    if (!BRIEF_ROLES.includes(r)) { e.push(`config.briefs.${r}: unknown brief role`); continue; }
    const d = raw[r]?.dir;
    if (d !== undefined && (typeof d !== 'string' || !d || path.isAbsolute(d) || path.normalize(d).startsWith('..'))) e.push(`config.briefs.${r}.dir must be a relative folder inside the workspace`);
  }
  const ids = new Set();
  const items = new Set(ctx.backlog.features.map((f) => f.id));
  for (const b of briefList(ctx)) {
    const at = (m) => e.push(`${b.id}: ${m}`);
    if (ids.has(b.id)) at('duplicate brief id');
    ids.add(b.id);
    if (!BRIEF_ROLES.includes(b.role)) at(`unknown role "${b.role}"`);
    if (!BRIEF_STATUSES.includes(b.status)) at(`unknown status "${b.status}"`);
    for (const id of b.for || []) if (!items.has(id)) at(`for: unknown work item ${id}`);
    if (b.status === 'done' && !b.report) at('done without a report');
  }
  return e;
}
