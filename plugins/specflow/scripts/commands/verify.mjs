import { UserError, getFeature, getRepo, logHistory, repoDir } from '../lib/state.mjs';
import { EVIDENCE_KINDS, WAIVABLE } from '../lib/lifecycle.mjs';
import { currentBranch, headSha } from '../lib/git.mjs';
import { assertBranch } from '../lib/branchcheck.mjs';
import { appendEvidence, runVerify, tail } from '../lib/verify.mjs';
import { emit, need } from './io.mjs';

export function cmdVerify(args, ctx) {
  const [sub, id] = args._;
  if (sub !== 'run') throw new UserError('usage: verify run <id> --repo r [--kind test|build|lint]');
  const f = getFeature(ctx, id);
  const repo = getRepo(ctx, need(args.flags.repo, '--repo required'));
  const kind = args.flags.kind || 'test';
  if (!['test', 'build', 'lint'].includes(kind)) throw new UserError('kind must be test, build or lint');
  const e = runVerify(ctx, f, repo, kind);
  logHistory(f, 'link', `verify ${kind} ${repo.name}: ${e.result}`);
  ctx.saveBacklog();
  emit(e, () => `${kind} on ${repo.name}: ${e.result.toUpperCase()} (exit ${e.exit_code}) at ${String(e.sha).slice(0, 8)}\n${e.tail.split('\n').slice(-8).join('\n')}`);
  if (e.result !== 'pass') process.exitCode = 1;
}

export function cmdEvidence(args, ctx) {
  const [sub, id] = args._;
  if (sub !== 'add') throw new UserError('usage: evidence add <id> --kind k [--repo r] --result pass|fail|waived --note s');
  const f = getFeature(ctx, id);
  const kind = need(args.flags.kind, `--kind required (${EVIDENCE_KINDS.join('|')})`);
  if (!EVIDENCE_KINDS.includes(kind)) throw new UserError(`kind must be one of ${EVIDENCE_KINDS.join(', ')}`);
  const result = args.flags.result;
  if (!['pass', 'fail', 'waived'].includes(result)) throw new UserError('--result must be pass, fail or waived (usage: evidence add <id> --kind k [--repo r] --result pass|fail|waived --note s)');
  // waived: the owner skipped a check on purpose ("skip the walkthrough", "I checked it on staging"). Honest record, never "pass".
  if (result === 'waived' && !WAIVABLE.includes(kind)) throw new UserError(`--result waived is for ${WAIVABLE.join(', ')} evidence; test and manual verification at HEAD cannot be waived`);
  if (result === 'waived' && !(typeof args.flags.note === 'string' && args.flags.note.trim())) throw new UserError('--result waived needs --note "owner: <who waived it and why, in their words>"');
  let sha = '';
  let branch = '';
  if (args.flags.repo) {
    const repo = getRepo(ctx, args.flags.repo);
    assertBranch(ctx, f, [repo.name]);
    const dir = repoDir(ctx, repo);
    sha = headSha(dir) || 'none';
    branch = currentBranch(dir) || '';
  }
  const e = appendEvidence(ctx, f, { kind, repo: args.flags.repo, result, note: typeof args.flags.note === 'string' ? args.flags.note : '', sha, branch, tail: '' });
  logHistory(f, 'link', `evidence ${kind} ${result}`);
  ctx.saveBacklog();
  emit(e, `${f.id}: ${kind} evidence recorded (${result})`);
}

// ---------- views ----------
