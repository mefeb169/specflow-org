# Changelog

Format: [Keep a Changelog](https://keepachangelog.com/). Versions follow the plugin version in `plugins/specflow/.claude-plugin/plugin.json`.

## [0.14.0] - 2026-12-07
A Sonnet main session can run as the PM. Measured on 42 Sonnet main sessions in Wali_app and HJI since 2026-11-16 (27 read in full), compared with 36 Opus sessions (docs/usage-findings.md section 8): the Sonnet PM read files itself twice as often per turn (13.6 vs 7.9 per 100 turns) and edited code twice as often (3.6 vs 1.7). It approved gates without asking twice as often, used AskUserQuestion half as often, and spawned 15 role agents with no model. Most of that traced to the framework, not to the model: wording only Opus filled in, CLI output that pointed the wrong way, and gaps that left no legal route.
### Added
- UserPromptSubmit hook `scripts/hooks/user-prompt.mjs`: one short PM reminder on every user message in a specflow workspace (load `specflow:flow`, no request is exempt, where each kind of request goes). Owners had written per-workspace hooks for this in both workspaces. `session.prompt_reminder: false` turns it off.
- `evidence add --result waived --note "owner: ..."` for review, ux-review, release and post-release: the owner's "skip the walkthrough" or "I checked it on staging" is now recorded as such, instead of as a pass. It satisfies the stage criteria; test runs cannot be waived.
- Marketing renders visual sets (brochures, post images, one-pagers): one HTML per variation, rendered to PNG with a renderer the workspace already has, two passes at most. The agent gets a shell for rendering and `brief done` only.
### Changed
- The flow skill starts with a routing table for every kind of request (feature, continue, research, content, code question, browser walkthrough, ops or urgent fix, discussion only, trivial text, specflow itself). Its description triggers on all of them. It also adds explicit rules: copy the packet's agent, model and prompt; never use `general-purpose` for role work; approve only the gate the user named; when auto mode denies the approval prompt, ask the user; a failing `verify run` goes to the verifier; no ticking tasks.md or git surgery; the owner's word is `waived` evidence; what to do with a finished brief. The skill grows from 6.9 KB to 10.4 KB.
- `dispatch --json` `model` is always a value the Agent tool takes: a full id such as `claude-sonnet-5-5` becomes `sonnet`, and `inherit` becomes `null` (omit the field). A Sonnet PM given the full id had dropped the model entirely.
- The `next:` line (status, brief, handoff, dashboard) names a gate only when that gate is required and not yet approved. Before, it always said "get spec gate approved" at `specified` and "get implement gate approved" at `planned`, even on the lite lane or after approval, and the PM learned to ignore it.
- `gate approve` before the gate's stage says which work comes first and which role owns it, and that the gate is not due yet. Before, the PM ran `stage set` to make the gate fit.
- Marketing is on by default (off made every marketing brief a PM fallback in the main session).
- `brief add --sources` takes workspace files as well as URLs.
- The session brief and the CLAUDE.md block name the real skill (`specflow:flow`; there is no skill called `specflow`) and say every request goes through it.
- Windows: the workspace root always uses an upper-case drive letter. `verify run` from a `d:\...` cwd failed with "Vitest failed to find the runner", and the PM spent many turns debugging it as flakiness.
- Tests `tests/sonnet-pm.test.mjs`.

## [0.13.0] - 2026-11-29
Roles for general work. Before this, no specflow role could use the web: asking the product role to research a competitor came back with "subagents have no web access", and the PM session did the research itself (search, fetch, curl, grep), using up its context. Research and go-to-market content now have a role, a method and a record.
### Added
- `researcher` role (agent `specflow:researcher`, on by default, opus, WebSearch and WebFetch) with a method in `skills/research/SKILL.md`: source plan by depth, fallbacks for client-rendered sites, a fixed sourced report (sources table, feature catalogue, fit with our product, phasing, confidence and gaps), `[web:n]` and `[inferred]` tags on every claim.
- `marketing` role (agent `specflow:marketing`, off by default, sonnet, no shell): pitch documents, stakeholder notes, social posts, video scripts, landing copy; never presents unfinished features as available.
- Briefs: `specflow brief add|list|show|done|drop` and `specflow dispatch B-n`. Reports go to `config.briefs.<role>.dir` (default `research/`, `marketing/`). Linked reports appear on the `Research:` line of product, ux and architect packets. `question add --to research` is valid; `brief done` answers the linked question.
- Setup questions `roles.marketing` and `briefs.research_dir`. `status` shows open briefs; the dashboard lists them.
### Changed
- `dispatch <item> --role researcher|marketing` is refused with the brief command. The flow skill sends research and content requests to briefs, and web research never runs in the PM session.
- `specflow brief` with no subcommand is still the session brief.
- Tests `tests/briefs.test.mjs`.

## [0.12.0] - 2026-11-29
Work and evidence can no longer be recorded on the wrong branch. Several features share one working tree, so a stray checkout used to give "fresh" evidence (same HEAD) that belonged to different work, and builders that committed to the wrong branch.
### Changed
- `verify run`, `evidence add --repo` and `dispatch` (builder, lead, reviewer) refuse when the repo is on another branch than the item's recorded one. The error names both branches and prints the `git switch` command. No override flag, and nothing switches branches by itself.
- Evidence entries record the branch. The accepted gate and `deliver` treat evidence recorded on another branch as stale even at the same SHA. Entries from before 0.12.0 (no branch) are judged by SHA only.
- The session-start wrong-branch warning says that verify and dispatch refuse until you switch, with the command.
- `deliver` words its wrong-branch problem the same way (shared helper `lib/branchcheck.mjs`).
- Unchanged by design: every high-stakes command (deliver, merge, gate approve, release, branches create, upgrade --apply, raw git push) still asks in auto mode.
- Tests `tests/branchcheck.test.mjs`.

## [0.11.0] - 2026-11-29
A progress dashboard that specflow keeps current by itself, so work can be followed by title instead of by id.
### Added
- `specflow dashboard [--open] [--out dir]`: writes `.specflow/cache/dashboard/index.html` and `data.js`. The page shows waiting-on-you (with the exact command), in-progress cards (stage bar, task progress per repo, branches, PR links, task checklist), next up, blocked, open questions, recent activity, and a collapsed searchable backlog and done list; light/dark, phone width, no server, no external requests.
- Automatic upkeep: any command that saves state regenerates it; the Stop hook regenerates it when a `tasks.md` of an active item changed. Silent, best effort, no model tokens. Config `dashboard.enabled`, `dashboard.refresh_seconds`.
- The session brief names the page when it exists.
### Changed
- Text output shows the item title next to the id in `question list` and blocker messages (JSON unchanged).
- Tests `tests/phase7.test.mjs`.

## [0.10.0] - 2026-11-27
Task-level execution: smaller, self-contained units of work and clear points. Measured first: clearing the PM session at workflow boundaries beat the plain 100k budget by only 1.3 points on average (`docs/usage-analysis/clearsim.mjs`, findings section 7), so it ships opt-in; the builder side (cards) is the main change. A 0.9.0 workspace keeps working before `specflow upgrade --apply`.
### Added
- Task cards: `dispatch` for a builder writes `.specflow/cache/cards/<id>-<repo>.md` (batch tasks, cited acceptance from spec.md, the repo's Repository Impact row, branch, test command, rules; at most 120 lines / 8 KB) and names it on a `Card:` line; the packet carries `card`. The build skill and builder agent read the card first.
- Model per task: `[model:haiku|sonnet|opus]` on a task line (`check tasks` rejects unknown values); a batch ends before the first task with a different model; the tag is capped at the builder's configured model. `team.task_models` (default true), `team set --task-models`.
- Clear points (opt-in): `session.clear_at: boundary` with `session.soft_budget` (80,000). The Stop hook, after the hard budget check, asks the PM to checkpoint and tell the user it is safe to `/clear` once a unit of work finished since the session (or the last clear point) started. SessionStart records the session start.
- Handoff: a `Resume with:` line with the exact command a fresh session runs.
- `docs/usage-analysis/clearsim.mjs` and findings section 7. Upgrade migration `0.10.0`; tests `tests/phase6.test.mjs`.
### Changed
- Skills: flow (clear points, resume from `Resume with:`), build (card first), architect (model tags), lifecycle reference.
### Known gaps
- `team.workflow` (`feature|task`) is asked in setup and stored, but nothing reads it yet.

## [0.9.0] - 2026-11-27
Smaller runs, from measured use on three workspaces (2.2B tokens): the PM session was 41-52% of all tokens and builders 13-35%; specialists (product, ux, verifier, reviewers) were 7% or less each. A 0.8.0 workspace keeps working before `specflow upgrade --apply`.
### Added
- Builder task batches: `dispatch <id> --repo r` gives a builder only the next `team.builder_batch` open tasks of that repo (default 5, `0` = all), in tasks.md order (`T` ids, or `#n` by position); the packet carries `tasks` and `tasks_left`, and the PM dispatches a fresh builder for the next batch. Simulated on the real runs, splitting builder runs at about 40 turns cuts builder tokens by 29% (Wali), 36% (madfit) and 11% (HJI), including the cost of re-orienting each fresh builder. `team set --builder-batch n`.
- Rework packets: during a rework round the builder and lead prompts say to fix only the findings in verification.md for that repo, with the round's reason.
- Upgrade migration `0.9.0`; tests `tests/phase5.test.mjs`.
- `specflow usage [id] [--since date --all --transcripts dir]`: tokens per work item from Claude Code's transcripts (`~/.claude/projects/<workspace>`, `CLAUDE_CONFIG_DIR` honoured), split into PM and team, with fresh input, output and the average per finished item; with an id, per role and model. Subagents are attributed by their `specflow dispatch: role <r>. <id>` prompt (others by the first known id in their prompt); PM turns count toward the item named by the PM's last `specflow` command. Usage lines repeated for one message are counted once. Read-only. Tests `tests/usage.test.mjs`.
### Changed
- Session budget default 100,000 tokens, repeating every 50,000 (was 150,000 and 100,000). Simulated on the sessions since 0.8.0, 100k cuts PM context tokens by 19-26%. The migration lowers only values still at the 0.8.0 defaults.
- The dispatch prompt always ends with the subagent-contract line, even when it is shortened to its 1,200-character limit.
- Skills: the build skill gains "Keep your context small" (one batch per run, about 40 tool calls, read slices not whole files, quiet tests, no screenshot loops, rework from the findings); the architect names the files each task touches and keeps tasks small; verify and ux cap screenshots; the flow skill keeps the PM to CLI output and the handoff (code and document questions go to a role or a read-only Explore agent; no general-purpose agents for role work) and re-dispatches builders per batch.

## [0.8.0] - 2026-11-15
Token efficiency, from measured use: about 76% of input tokens were main-session context re-read on every turn (median 172k tokens per turn, two sessions of 1,000+ turns). A 0.7.0 workspace keeps working before `specflow upgrade --apply`.
### Added
- Session budget: the Stop hook reads the last main-session turn's context size from the transcript; past `session.context_budget` (default 150,000 tokens) it keeps the PM going for one turn to run `specflow checkpoint` and tell the user to start a fresh session. It repeats every `session.repeat_every` (100,000) tokens, never twice in a row, and resets after a compaction. `0` turns it off.
- Lean PM guard: while an item is implementing, a main-session Edit/Write in that repo is denied with the `specflow dispatch <id> --repo <name>` route (`guards.pm_source_edits`: deny, ask or off). Subagents, and workspaces with builder and lead both disabled, are unaffected.
- Model policy by task complexity (`team.model_policy: auto`, default): `dispatch` rates the item low, medium or high (repos, migrations, task count, risk, rework rounds, lane) and picks the lowest tier that fits each role, capped at the role's configured model. The packet carries `complexity`, `model_ceiling` and `model_reason`. `feature set <id> complexity low|medium|high|auto` overrides; `team set --model-policy fixed` restores configured models.
- `dispatch <id> --role reviewer --repo <name>`: the verifier gets the independent reviewer's model from it. Before, the reviewer always ran on its agent default (sonnet) and `team.roles.reviewer.model` was unused.
- Upgrade migration `0.8.0`; tests `tests/phase4.test.mjs`.
### Fixed
- File edits no longer prompt in Auto Mode (and `acceptEdits`, `bypassPermissions`, `dontAsk`), where the user already approved edits: the source-edit-outside-implementing, instruction-file and PM-edit `ask` checks stay silent there. Gates, delivery, release, destructive commands and every `deny` are unchanged. Measured on real use: 59 such prompts in Auto Mode.
- The shell state-file guard fired on read-only commands (all 14 real cases, e.g. `grep ... .specflow/config.json; ... 2>&1`) because any `>` on the line counted as a write. It now flags only commands that write a state file (redirect, tee, `sed -i`, cp/mv target, rm, PowerShell write cmdlets, inline-script writes) and denies them with the CLI route, the same as Edit/Write, instead of asking.
### Changed
- The flow skill asks the PM to keep its session lean (no code edits, test runs or screenshots in the main session) and never to raise a dispatched model; the verify skill asks for quiet test output.

## [0.7.0] - 2026-10-20
Phase 3 of the team-model roadmap: delivery and release pipelines. A 0.6.0 workspace keeps working before `specflow upgrade --apply`.
### Added
- `deliver <id> [--dry-run]`: from a verified state only, pushes the item's branch (never `--force`) and opens or updates ONE pull request per repo with `gh`, in deploy order; refuses a merged or closed PR for the branch; records `delivery` on the item and `delivery` evidence. `deliver status <id>` refreshes PR states and records `merge` evidence once all are merged; `deliver merge <id>` works only in `push-pr-merge` mode after the acceptance gate.
- Release configuration `release.steps`, `release.post_release`, `release.require_merged` with `release step add|rm|list` and `release set`.
- `release plan <id>` (writes `release.md`, keeps the rollback notes), `release run <id> [--step name --again]` (steps without approval run in order and stop at the first that needs approval; progress, evidence, stops at the first failure), `release verify <id>` (post-release checks).
- Release role `specflow:release-manager` (sonnet, enabled with `release.by_ai`): proposes steps, checks migrations, writes rollback notes; `dispatch` routes an accepted item with an approved acceptance gate to it, or to the PM. Setup asks `release.steps` when release by AI is on.
- Guard: `deliver` (except `status` and `--dry-run`), `release run` and `release verify` ask in the main session, are denied unattended, and are denied for subagents.
- Evidence kinds `delivery` and `merge`; upgrade migration `0.7.0`; `SPECFLOW_GH` selects the `gh` executable (used by tests).
### Changed
- Dispatch prompts for builder, lead and verifier carry a `Testing:` line (unit tests required, test data rules); the verify skill treats logic without tests as a blocking finding when unit tests are required.
- Setup explanations for testing, release and graphify now describe what happens (graphify is still only recorded).
- The flow skill covers delivery and release; the handoff file and `status <id>` show the delivery table; `released` needs every configured release step when release by AI is on.

## [0.6.0] - 2026-10-20
Phase 2 of the team-model roadmap: roles as subagents. A 0.5.0 workspace keeps working before `specflow upgrade --apply`.
### Added
- Role agents `product`, `architect`, `ux`, `lead`, `builder`, `verifier` (next to `independent-reviewer` and `repo-profiler`) with a model policy (opus plans, sonnet builds, haiku profiles) and a shared subagent contract (no user contact, questions via `question add`, checkpoint, report of at most 15 lines).
- `team` commands: roles, models, `--enabled`, `locked` roles, `communication`, `workflow`, leads per area, `team generate` (ux from repos, lead suggestion with 4+ repos).
- `dispatch <id>`: deterministic packet (role, agent, model, repo, repos still to do in deploy order, prompt under 1,200 characters); disabled roles fall back (ux to architect, lead to builder, otherwise the PM).
- Guard: subagent calls (hook input has `agent_id`) are denied `gate approve`, `init`, `upgrade --apply`, `install`, `uninstall`, `specify init`, `git push`, `gh pr create|merge`.
- Setup interview as data: `setup questions|apply|status`; answers are validated, written to config and logged as decisions. New skill `specflow:setup`.
- Config keys `team`, `delivery`, `release`, `testing`, `tools` (the last three are recorded now and used by later phases); upgrade migration `0.6.0`.
- Eval case `pm-dispatches-role`.
### Changed
- The `flow` skill is now the PM loop: dispatch, spawn, read the report, route questions, present gates. The PM does no role work except when a disabled role falls back to it.
- Role skills gain a "When dispatched as a subagent" section; lifecycle.md gains the stage-to-role-to-agent table and the lead rule; the workspace CLAUDE.md block states that only the PM talks to the user and approves gates.
- `status` with more than 30 open items and no milestone lists only items past `proposed` plus a summary line (`status --all` shows everything).

## [0.5.0] - 2026-10-20
Phase 1 of the team-model roadmap: continuity and lean context. Schema v2; a 0.4.0 workspace keeps working before `specflow upgrade --apply`.
### Added
- Work item kinds (`feature`, `slice`, `bug`, `debt`, `chore`), lanes (`full`, `lite`) with configurable lite gates, `milestone`, `tags`, `origin`.
- `slice add`, the size rule at `planned` (`check size`, `size_waiver`) and container features.
- `issue add|list`, `feature drop|restore`, `question add|answer|list`, `intake <file>`.
- `focus`, `interrupt` (park, P0 urgent item, conflict report), `resume`, `milestone`; `next` and `status` filter by milestone and hide done/dropped items (`--all`).
- `checkpoint` and generated handoff files (`specs/<dir>/handoff.md`, at most about 60 lines), regenerated on stage changes, gate approvals and rework; new `PreCompact` hook and a handoff refresh in the `Stop` hook.
- `rework start|close`: review fixes stay on the same branch, no new PR.
- `.specflow/memory.json` with `pref`, `decision` and `lesson` commands (guarded like the other state files); answered questions are logged as decisions.
- Upgrade migration `0.5.0`; `upgrade --apply` now saves the backlog as well as the config.
- Eval case `resume-from-handoff`.
### Changed
- The session brief shows Focus, Parked, Milestone, Preferences and open questions and stays under about 1,500 characters (long lines are truncated, lowest-priority lines dropped).
- Skills: lifecycle and role contract (artifact budgets, issues instead of scope growth, questions, checkpoints), flow (focus, interrupts, no re-asking), architect (slicing), verify (rework rounds), build, product (intake).
- The split of `backlog.json` into per-feature files was dropped from Phase 1 (the cost is in CLI output, which is now smaller).

## [0.4.0] - 2026-10-16
Renamed to **specflow**. Names are now frozen.
### Changed (breaking)
- Plugin `specflow-org` -> `specflow`, marketplace `specflow-marketplace` (install id `specflow@specflow-marketplace`), skills `specflow:flow`, `specflow:product`, `specflow:ux`, ... (the orchestrator is `specflow:flow`: Claude Code does not expose a plugin-root skill, and a skill named like the plugin becomes `specflow:specflow`).
- CLI `sdlc` -> `specflow` (alias `sflow`); workspace state folder `.sdlc/` -> `.specflow/`; env vars `SDLC_*` -> `SPECFLOW_*`; CLAUDE.md markers `sdlc:` -> `specflow:`.
### Added
- Installable command-line package `@mefeb169/specflow` (repo root `package.json`) providing `specflow` and `sflow`; `--version`.
- `specflow install` / `uninstall`: install the plugin for a project from a local copy or `owner/repo`, no marketplace listing needed; `--fix-legacy` removes a stale `specflow-org-marketplace` registration that would otherwise shadow the new marketplace.
- Legacy `.sdlc/` workspaces keep working (and stay guarded) until `specflow upgrade --apply` migrates them (migration 0.4.0: renames the folder, rewrites the CLAUDE.md block and the .gitignore line).
- README rewritten with local-install, per-project, team and troubleshooting instructions.
### Fixed
- Upgrade now saves to the right state folder after renaming it mid-run.

## [0.3.0] - 2026-10-15
First public release candidate.
### Added
- Packaged as plugin `specflow-org` in marketplace `specflow-org-marketplace` (plugin files under `plugins/specflow-org/`), MIT licensed, with `NOTICE` for the bundled Apache-2.0 `frontend-design` skill.
- `sdlc upgrade` (dry run by default, `--apply` is additive and never overwrites user files) and workspace/plugin version tracking.
- Spec Kit install-style (`skills`/`commands`) and version-range detection in `sdlc doctor`.
- Gate approvals, `init`, `branches create`, `upgrade --apply`, `specify init` and destructive commands are denied (not asked) in `bypassPermissions`/`dontAsk` modes.
- Plugin evals (5 cases) and a GitHub Actions workflow (3 OS x Node 18/22).
### Changed
- Hooks use exec form (`node` + args). The CLI is split into command modules. Tests run in about 40 s (`SDLC_SKIP_TOOL_PROBE`).
### Fixed
- Guard no longer treats prose inside `cat <<EOF` heredocs (for example a spec mentioning `sdlc branches create`) as a command.

## [0.2.0]
### Added
- UI/UX support: `sdlc-ux` role, `ui` trait, `ux.md` checks, `ux-review` evidence, design-system template, vendored `frontend-design` skill.
### Fixed
- The scan's design-system evidence now reaches `sdlc-ux` through `sdlc status`.

## [0.1.0]
### Added
- Phase 1: `sdlc` CLI (state, lifecycle, gates, evidence, scan, branches), hooks (session brief, guards, validation), role skills (orchestrator, discover, product, architect, build, verify) and two subagents.
