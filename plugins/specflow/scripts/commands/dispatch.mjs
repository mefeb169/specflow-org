import { UserError, getFeature, logHistory, now } from '../lib/state.mjs';
import { dispatchBrief, getBrief, isBriefId } from '../lib/briefs.mjs';
import { dispatch } from '../lib/dispatch.mjs';
import { emit, need } from './io.mjs';

export function cmdDispatch(args, ctx) {
  const first = args._[0];
  if (isBriefId(first)) {
    if (args.flags.role !== undefined || args.flags.repo !== undefined) throw new UserError('a brief has one role and no repo: dispatch it as `dispatch B-n`');
    const b = getBrief(ctx, first);
    const d = dispatchBrief(ctx, b);
    b.dispatched_at = now();
    ctx.saveMemory();
    return emit(d, () => [d.agent ? `agent: ${d.agent}  model: ${d.model}` : `PM does this itself (${d.requested_role} disabled)`, d.agent ? `model choice: ${d.model_reason}` : '', 'prompt:', d.prompt].filter(Boolean).join('\n'));
  }
  const f = getFeature(ctx, need(args._[0], 'usage: dispatch <id|B-n> [--role r] [--repo name] [--question Q-n]'));
  const flags = {};
  for (const k of ['role', 'repo', 'question']) if (args.flags[k] !== undefined) flags[k] = args.flags[k];
  const d = dispatch(ctx, f, flags);
  logHistory(f, 'link', `dispatch ${d.role}`);
  ctx.saveBacklog();
  emit(d, () => [
    d.agent ? `agent: ${d.agent}  model: ${d.model}${d.covered_by ? `  (covers disabled ${d.requested_role})` : ''}` : `PM does this itself (${d.requested_role} disabled)`,
    d.agent ? `model choice: ${d.model_reason}` : '',
    d.repos_todo.length > 1 ? `repos to do (deploy order): ${d.repos_todo.join(', ')}` : '',
    'prompt:',
    d.prompt,
  ].filter(Boolean).join('\n'));
}
