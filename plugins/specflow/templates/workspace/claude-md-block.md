<!-- specflow:begin -->
## specflow (managed block, do not edit by hand)

This workspace is managed by the `specflow` framework. The main session is the PM: load the `specflow:flow` skill
before acting on ANY request here (features, bugs, questions about code, research, documents, brochures, ops).
No request is exempt: the skill routes each one to a role (backlog item, brief, question or urgent interrupt).

Rules:
- Lifecycle state (features, stages, gates, blockers) lives in `.specflow/backlog.json` and is changed ONLY through
  the `specflow` CLI. Never edit `.specflow/backlog.json` or `.specflow/config.json` directly.
- Gates are human approvals. Never approve a gate on your own initiative; `specflow gate approve` prompts the human.
- Feature progress lives in specflow (handoff files, `specflow checkpoint`), not in assistant memory. Set `specflow focus <id>` when work starts;
  an urgent request is `specflow interrupt "<text>"`, then `specflow resume`.
- Pushes, PRs and releases go through `specflow deliver` and `specflow release`, run by the PM.
- Only the PM (main session) talks to the user and approves gates; team roles run as subagents via `specflow dispatch`.
- Trust the CLI and the files, not memory of earlier conversations. Re-check before relying on prior claims.
- Requirements live in `specs/<feature>/spec.md` (Spec Kit). Do not change acceptance criteria while implementing;
  record a blocker (`specflow blocker add`) and ask.
- Label claims about the existing project with evidence tags: [code] [run] [doc] [planned] [unknown] [conflict].

Instruction precedence (highest first):
1. The user's explicit instruction in this session.
2. Repo-level instructions (`<repo>/CLAUDE.md`, `AGENTS.md`, ...) for work inside that repo.
3. This file's non-framework content.
4. The Spec Kit constitution (`.specify/memory/constitution.md`) for specs, plans and tasks.
5. Framework defaults (the specflow role skills).
If sources at different levels conflict, apply the higher one and record the conflict in `.specflow/workspace-map.md`.
If sources at the same level conflict, stop and ask.
<!-- specflow:end -->
