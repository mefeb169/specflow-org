# Task 8 Plan: refuse work on the wrong branch (and keep auto mode asking)

Source request: [task-8.md](task-8.md). Two problems:
1. **Auto mode still prompts.** File edits run on their own in `auto` mode, but opening a PR, creating branches and similar steps still stop and ask.
2. **Which improvement suggestion saves usage?** The owner asked which of the suggestions pasted in task-8.md is crucial and actually saves usage.

State reviewed: specflow 0.11.0 (`309431f`, PR #4 merged), mainly [lib/guard.mjs](../plugins/specflow/scripts/lib/guard.mjs), [lib/verify.mjs](../plugins/specflow/scripts/lib/verify.mjs), [lib/dispatch.mjs](../plugins/specflow/scripts/lib/dispatch.mjs), [lib/deliver.mjs](../plugins/specflow/scripts/lib/deliver.mjs) and [lib/gates.mjs](../plugins/specflow/scripts/lib/gates.mjs).
Audience: the owner (Parts A and B). Part C is the build spec for the implementing agent.
Release: **0.12.0**.
Status: **Decided (owner, 2026-11-29). Plan only, not implemented yet.**

---

# Part A: What the source shows

## A1. The prompts in auto mode come from specflow, and they stay
The PreToolUse guard ([guard.mjs:96-100](../plugins/specflow/scripts/lib/guard.mjs#L96-L100)) sends high-stakes actions through `gate()`. `gate()` asks in every mode that can show a prompt, `auto` included. That covers `deliver`, `deliver merge`, `branches create`, `upgrade --apply`, `init`, `install`, `uninstall`, `gate approve`, `release` and raw `git push` / destructive patterns. Only file edits are silent in `auto` (`EDITS_APPROVED_MODES`, 0.9.0).

**Decision: no change.** All of these keep asking in `auto` mode, raw `git push` included. A mode-aware allow list (`guards.auto_mode_allow`) was considered and rejected. The existing GRD-1 test already pins this behaviour.

## A2. Wrong-branch work is warned about, not stopped
- The session-start warning reports a mismatch ([render.mjs:104](../plugins/specflow/scripts/lib/render.mjs#L104)), and `deliver` refuses one ([deliver.mjs:66](../plugins/specflow/scripts/lib/deliver.mjs#L66)). Nothing else checks.
- **`verify run` records evidence for whatever branch is checked out** ([verify.mjs:71-85](../plugins/specflow/scripts/lib/verify.mjs#L71-L85)). The `verifying` gate only compares the evidence SHA with HEAD ([gates.mjs:186](../plugins/specflow/scripts/lib/gates.mjs#L186)). So evidence taken on another feature's branch is "fresh" and passes the gate. **That is wrong evidence, accepted.**
- `dispatch` hands a builder a repo without checking its branch. The builder commits to the wrong branch, and the run is redone once the mismatch is found. Builder runs are 13-35% of all tokens ([usage-findings.md](../docs/usage-findings.md)).
- This keeps happening because several features share one working tree. Wali App shows it today: the repo is on `019-erp-1-…`, while F-002's branch is `016-x-2-…`.

## A3. The pasted suggestions, judged against the source
| Suggestion | Verdict |
|---|---|
| Branch and HEAD drift (list 1, #2) | **Do it (this plan).** It is the only gap that produces accepted wrong evidence, and it wastes builder runs. |
| Evidence bound to a commit (list 2) | Mostly done. Evidence stores the SHA, and the gate and `views` mark it stale. Part C3 adds the branch. |
| Model routing by task type (list 2) | Done in 0.10.0 (`[model:…]` per task). |
| Cost per feature (list 2), dispatch cost (list 1, #7) | `specflow usage` covers it. |
| One-screen dashboard (list 2) | Done in 0.11.0. |
| Baseline-aware test gate (list 1, #4) | Worth doing later. It ends blocked-and-retry loops, but it is narrower than drift. |
| Gate review, upgrade in doctor, question tags, config out of CLAUDE.md, notifications | They reduce friction, not tokens. Not in this task. |

---

# Part B: Decisions (owner, 2026-11-29)

1. **Auto mode:** every specflow high-stakes command keeps asking. No allow list.
2. **Raw `git push`:** keeps asking in every mode.
3. **Wrong branch:** refuse and print the `git switch` fix. No override flag. No automatic switching.

---

# Part C: Build spec

## C1. One helper
`branchMismatch(ctx, f, repoName)` in [lib/git.mjs](../plugins/specflow/scripts/lib/git.mjs) or a small new `lib/branchcheck.mjs`. It returns `null`, or `{ repo, want, current, fix }`, where `fix` is `git -C "<dir>" switch <want>`.
- If no branch is recorded for the item and repo (before `branches create`, or a repo without branches), it returns `null`. Nothing that today's flow allows is refused.
- If the repo is not a git repository, it returns `null`. `deliver` already reports that case.
- A slice is checked against its recorded branch, which is named after the parent's spec folder since `efd2d70`.
- `deliver.mjs:64-66` switches to the helper, so the message is worded the same everywhere.

## C2. Where it refuses
| Command | Check | On mismatch |
|---|---|---|
| `verify run <id> --repo r` ([lib/verify.mjs](../plugins/specflow/scripts/lib/verify.mjs) `runVerify`, before `spawnSync`) | repo `r` | `UserError`; no evidence written |
| `evidence add <id> --repo r` ([commands/verify.mjs](../plugins/specflow/scripts/commands/verify.mjs) `cmdEvidence`) | repo `r` | same |
| `dispatch <id>`, role builder / lead / reviewer ([lib/dispatch.mjs](../plugins/specflow/scripts/lib/dispatch.mjs), after `pickRepo`, before the prompt is built) | the picked repo, or every repo of the item when a lead takes all of them | `UserError`; no prompt printed, no history line |
| `deliver` | unchanged behaviour, now uses the helper | |

Error text: `${f.id} ${repo}: on branch "${current}", the item's branch is "${want}". Work here would belong to the wrong feature. Switch first: ${fix}`

## C3. Evidence records its branch
- `runVerify` and `cmdEvidence` also store `branch: currentBranch(dir)` in the evidence entry.
- The `verifying` gate ([gates.mjs:186](../plugins/specflow/scripts/lib/gates.mjs#L186)) and the `deliver` preflight treat an entry with `branch` ≠ the item's recorded branch as stale, for example: `verification for "${name}" was recorded on branch ${last.branch}, the item's branch is ${want}`.
- Old entries without `branch` are judged by SHA only, as today.

## C4. Session start
The warning in `render.mjs` stays. Its text gains: "verify and dispatch will refuse until you switch: `<fix>`".

## C5. Docs
- README: one line in the hooks/guards section saying that `verify`, `evidence add` and `dispatch` refuse a branch mismatch.
- Flow skill ([skills/flow/SKILL.md](../plugins/specflow/skills/flow/SKILL.md)): one line saying that a branch refusal means running the printed `git switch` (after checking the tree is clean), never working around it.
- CHANGELOG `[0.12.0]`. Bump the version in `package.json` and `.claude-plugin/plugin.json`.

## C6. Tests (phase3 covers verify and dispatch)
- **BR-1.** Item with a recorded branch, repo on another branch: `verify run` exits non-zero, no evidence entry is appended, and stderr contains the `git switch` command.
- **BR-2.** The same for `evidence add --repo` and `dispatch` (builder).
- **BR-3.** No recorded branch → `verify run` runs as today.
- **BR-4.** Evidence with `branch` ≠ item branch and SHA = HEAD → the `verifying` gate fails with the branch message. An old entry without `branch` → judged by SHA only.
- **BR-5.** Lead covering two repos, one on the wrong branch → `dispatch` refuses and names that repo.
- GRD-1 stays unchanged and confirms that auto mode still asks.

`npm test` passes.

## C7. Manual check in Wali App
1. On the F-002 mismatch the session warning shows: `specflow verify run F-002 --repo <backend>` should refuse and print the switch command.
2. After the switch it runs, and the new evidence entry carries `branch`.

## C8. Optional measurement (after release)
Run `specflow usage --since <release date>` in the three workspaces after a week. Then count builder or verifier runs that were redone after a branch mismatch, compared with [usage-findings.md](../docs/usage-findings.md).
