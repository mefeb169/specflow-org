// A repo must be on the item's own branch before work or evidence is recorded for it. Several features share one
// working tree, so a stray checkout otherwise yields evidence (or a builder run) that belongs to different work.
import { UserError, repoDir } from './state.mjs';
import { currentBranch, isGitRepo } from './git.mjs';

/** null when fine (or nothing to compare), else { repo, want, current, fix }. */
export function branchMismatch(ctx, f, repoName) {
  const want = f.branches?.[repoName];
  const repo = ctx.config.repos.find((r) => r.name === repoName);
  if (!want || !repo) return null;
  const dir = repoDir(ctx, repo);
  if (!isGitRepo(dir)) return null;
  const current = currentBranch(dir);
  if (!current || current === want) return null;
  return { repo: repoName, want, current, fix: `git -C "${dir}" switch ${want}` };
}

export function mismatchText(f, m) {
  return `${f.id} ${m.repo}: on branch "${m.current}", the item's branch is "${m.want}". Work here would belong to the wrong feature. Switch first: ${m.fix}`;
}

/** Throws a UserError naming the first repo (of `repoNames`) that is on the wrong branch. */
export function assertBranch(ctx, f, repoNames) {
  for (const n of repoNames) {
    const m = branchMismatch(ctx, f, n);
    if (m) throw new UserError(mismatchText(f, m));
  }
}

/** Evidence recorded on another branch than the item's is stale even when its SHA equals HEAD. Old entries (no branch) pass. */
export function evidenceOnOtherBranch(last, want) {
  return !!(last && last.branch && want && last.branch !== want);
}
