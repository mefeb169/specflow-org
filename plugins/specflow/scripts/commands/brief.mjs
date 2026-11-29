// Briefs: documents-as-work for the researcher and marketing roles (see lib/briefs.mjs).
import { UserError } from '../lib/state.mjs';
import { BRIEF_DEPTHS, addBrief, briefList, dispatchBrief, finishBrief, getBrief } from '../lib/briefs.mjs';
import { addDecision } from '../lib/memory.mjs';
import { now } from '../lib/state.mjs';
import { table } from '../lib/render.mjs';
import { csv, emit, need } from './io.mjs';

export const BRIEF_SUBS = ['add', 'list', 'show', 'done', 'drop'];
const USAGE = 'usage: brief add --role researcher|marketing "<text>" [--for F-1,F-2] [--question Q-n] [--depth quick|standard|deep] [--sources url,url] | brief list [--open] | brief show B-n | brief done B-n --report <path> --summary "<line>" | brief drop B-n --reason "<why>"';
const cut = (s, n) => (String(s).length > n ? `${String(s).slice(0, n - 3)}...` : String(s));

export function cmdBriefs(args, ctx) {
  const [sub, a] = args._;
  const f = args.flags;
  if (sub === 'add') {
    const b = addBrief(ctx, {
      role: need(f.role, '--role required (researcher or marketing)'),
      text: need(a, 'brief text required'),
      depth: f.depth === undefined ? 'standard' : f.depth,
      forIds: typeof f.for === 'string' ? csv(f.for) : [],
      question: typeof f.question === 'string' ? f.question : null,
      sources: typeof f.sources === 'string' ? csv(f.sources) : [],
    });
    ctx.saveMemory();
    return emit(b, () => `${b.id} added (${b.role}, ${b.depth}). Next: specflow dispatch ${b.id} --json`);
  }
  if (sub === 'list') {
    const rows = briefList(ctx).filter((b) => !f.open || b.status === 'open');
    return emit(rows, () => (rows.length ? table(rows.map((b) => ({ id: b.id, role: b.role, status: b.status, for: b.for.join(',') || '-', text: cut(b.text, 60), report: b.report || '-' })), ['id', 'role', 'status', 'for', 'text', 'report']) : 'No briefs.'));
  }
  if (sub === 'show') {
    const b = getBrief(ctx, need(a, USAGE));
    return emit(b, () => [`${b.id} [${b.status}] ${b.role}, depth ${b.depth}`, b.text, b.for.length ? `for: ${b.for.join(', ')}` : '', b.question ? `answers: ${b.question}` : '', b.sources.length ? `sources: ${b.sources.join(' ')}` : '', b.report ? `report: ${b.report}\nsummary: ${b.summary}` : ''].filter(Boolean).join('\n'));
  }
  if (sub === 'done') {
    const b = getBrief(ctx, need(a, USAGE));
    finishBrief(ctx, b, { report: need(f.report, '--report <path> required'), summary: need(f.summary, '--summary "<one line>" required') });
    let decision = null;
    if (b.question) {
      const q = ctx.backlog.questions.find((x) => x.id === b.question);
      if (q && q.status === 'open') {
        const answer = `${b.summary} (report: ${b.report})`;
        q.status = 'answered'; q.answer = answer; q.by = 'research'; q.answered_at = now();
        decision = addDecision(ctx, { question: q.text, answer, scope: q.feature, by: 'research' });
        ctx.saveBacklog();
      }
    }
    ctx.saveMemory();
    return emit({ brief: b, decision }, `${b.id} done: ${b.report}${decision ? `; ${b.question} answered (decision ${decision.id})` : ''}`);
  }
  if (sub === 'drop') {
    const b = getBrief(ctx, need(a, USAGE));
    if (b.status !== 'open') throw new UserError(`${b.id} is ${b.status}, not open`);
    b.status = 'dropped'; b.updated_at = now(); b.summary = need(f.reason, '--reason required');
    ctx.saveMemory();
    return emit(b, `${b.id} dropped`);
  }
  throw new UserError(USAGE);
}

export { BRIEF_DEPTHS, dispatchBrief };
