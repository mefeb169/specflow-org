# Task 9 Plan: roles for general work (research and go-to-market content)

Source request: [task-9.md](task-9.md). The owner often needs research on product features and goals ("search the features of a School ERP"), and today the main PM session ends up doing it. The School ERP research for WaliRides came out weaker than expected. The owner asks for more roles so the framework handles this kind of work well.
State reviewed: specflow 0.12.0 (`0ec852d`), the role files in [agents/](../plugins/specflow/agents/) and [skills/](../plugins/specflow/skills/), [lib/team.mjs](../plugins/specflow/scripts/lib/team.mjs) and [lib/dispatch.mjs](../plugins/specflow/scripts/lib/dispatch.mjs), and the Wali App transcripts for the ERP work (2026-11-27, sessions `5005698b`, `b574d844`, `4810721b`).
Audience: the owner (Parts A and B). Part C is the build spec for the implementing agent.
Release: **0.13.0**.
Status: **Draft. Part B uses the recommended defaults until the owner changes them. Plan only, not implemented yet.**

---

# Part A: What happened with the School ERP research

## A1. The timeline
1. **First research (good, but outside specflow).** The PM session started a `general-purpose` agent with web access. It wrote [sales/findings/school-erp-research.md](../../Wali_app/sales/findings/school-erp-research.md) (31 KB: products scanned, module catalogue, Pakistan specifics, transport workspace, phases, gaps). The flow skill forbids this route ("role work never through a general-purpose agent"), so it worked by accident, and its quality depended on a prompt written on the spot.
2. **schoolmentor.ai research (failed inside specflow).** The owner asked to "get features from schoolmentor.ai and see how to add them to WaliRides". The PM dispatched the `product` role. Product came back with **Q-84: "couldn't research schoolmentor.ai because subagents have no web access"**, and the spec used only the earlier file.
3. **The PM improvised.** A `web-fetch` agent got only the page title (the site renders client-side). A WebSearch found a Techjockey listing and other vendors. The owner had to paste the URL again. The PM then pulled the site's JavaScript bundle with `curl` and grepped the marketing strings out of it, all inside the main session. The result was saved by hand to `sales/findings/school-mentor-findings.md` and sent to product with SendMessage.

## A2. Why it was weak
| Cause | Where |
|---|---|
| **No specflow role can reach the web.** Every agent's `tools:` line is `Read, Grep, Glob, Bash, Edit, Write, Skill` (some fewer). | [agents/*.md](../plugins/specflow/agents/) |
| **Research has no owner and no method.** Nothing says what a good feature study contains (competitor matrix, sources, fit with our product, phasing, confidence). Each attempt got a different ad hoc prompt. | no skill covers it |
| **Research has no home.** No record, no id, no place for the report, no link to the feature. Findings landed in `sales/findings/` by hand and reached product through SendMessage. | CLI, dispatch packet |
| **Client-rendered sites defeat a plain fetch.** The bundle trick worked but was found by trial and error in the PM session. | method gap |
| **The PM paid for it.** Search results, the bundle grep and retries all stayed in the main session, which is already 41-52% of all tokens ([usage-findings.md](../docs/usage-findings.md)). The session hit its 100k budget. | flow "keep lean" rule broken by necessity |

## A3. The same gap beyond research
A keyword count of the owner's messages (approximate):

| Workspace | Research | Sales / marketing content | Examples |
|---|---|---|---|
| Wali App (474 messages) | ~6 | ~18 | "Research over social media strategies, create a visual document for stakeholders", "Act like a sales guy, make the pitch convincing", "3-4 more 15 s videos, research first", "copy-able meeting notes for stakeholders" |
| madfit (124) | 0 | ~4 | SEO product copy for the WordPress landing site |
| HJI (161) | ~2 | 0 | "research first, then propose the solution" (technical, already the architect's job) |

All of these ran in the PM session with no role, no method and no record. Two kinds of work recur: **research** (market, competitors, domain, features) and **go-to-market content** (pitch documents, stakeholder notes, social posts, video scripts, landing copy). Both are not backlog features: they end in a document, not in code.

---

# Part B: Decisions (recommended defaults; the owner may change them)

1. **Add two roles.**
   - **`researcher`** (on by default): market, competitor, domain and feature research with web access. Writes a sourced report.
   - **`marketing`** (off by default, turned on in setup or with `team set marketing --enabled true`): sales pitch documents, stakeholder notes, social posts, video scripts, landing copy. It reads the product and research files and writes content files.
2. **Roles considered and not added.** Data/scraping helper (2-3 requests; that is tooling, a chore item), technical writer (builders and release already write docs), separate sales role (merged into marketing), business analyst (already part of `product`).
3. **General work gets a record, the "brief".** `specflow brief add --role researcher "<question>" [--for F-205]` creates `B-n`. The PM dispatches it like an item, the role writes a report, `brief done` records it. Briefs live outside the backlog: no stages, no gates, no branches.
4. **Reports are files the owner can read and share.** Default folder: `research/` for the researcher and `marketing/` for marketing, at the workspace root. Both can be changed in config (Wali App would point research at `sales/findings`).
5. **Product can ask for research.** `question add --to research` becomes valid. The PM turns it into a brief, and the finished report answers the question. That is the path Q-84 needed.
6. **The PM still does no web research itself.** The flow skill routes it to the researcher.

---

# Part C: Build spec

## C1. Roles in the team model ([lib/team.mjs](../plugins/specflow/scripts/lib/team.mjs), [lib/models.mjs](../plugins/specflow/scripts/lib/models.mjs))
- `TEAM_ROLES` gains `researcher`, `marketing`. `ROLE_AGENT`: `specflow:researcher`, `specflow:marketing`.
- `DEFAULT_MODEL`: researcher `opus` (judgment over sources), marketing `sonnet`.
- Default `enabled`: researcher `true`; marketing `false` unless `config.team.roles.marketing.enabled`.
- `ROLE_FALLBACK`: none. A disabled role falls back to the PM, as today, and the packet says so.
- `ROLE_TIERS` in models.mjs: researcher low `sonnet`, medium and high `opus`; marketing `sonnet` at every level. A brief's complexity comes from `--depth quick|standard|deep` (default standard), not from repos or tasks.
- `QUESTION_TARGETS` ([lib/lifecycle.mjs](../plugins/specflow/scripts/lib/lifecycle.mjs)) gains `research`. `ROLE_TARGET.researcher = 'research'`.
- `team show`, `team set`, `validate` and `fillTeamDefaults` pick the new roles up through `TEAM_ROLES`. An old config needs no migration (defaults fill in).

## C2. Briefs (new state in `memory.json`)
Record: `{ id: "B-n", role, text, depth, for: [ids], question: "Q-n"|null, status: open|done|dropped, report: path|null, summary, created_at, updated_at }`. Kept in `memory.briefs[]`; a missing array reads as empty.

New command file `scripts/commands/brief.mjs`:
| Command | Effect |
|---|---|
| `brief add --role researcher\|marketing "<text>" [--for F-1,F-2] [--question Q-n] [--depth quick\|standard\|deep] [--sources url,url]` | Creates `B-n`. Refuses an unknown role, a role that is not a brief role, unknown item or question ids. `--sources` are must-check URLs the owner named. |
| `brief list [--open]`, `brief show B-n` | Table / detail. |
| `brief done B-n --report <path> --summary "<one line>"` | Requires the file to exist. Sets `done`. If the brief has a question, answers it with `"<summary> (report: <path>)"` `--by research`, so it is logged as a decision like any answer. |
| `brief drop B-n --reason "..."` | Sets `dropped`. |
Validation of `memory.briefs` goes into [lib/validate.mjs](../plugins/specflow/scripts/lib/validate.mjs) (ids unique, role valid, status valid, `for` ids exist).

## C3. Dispatch ([lib/dispatch.mjs](../plugins/specflow/scripts/lib/dispatch.mjs))
- `specflow dispatch B-n [--json]` builds a brief packet: `role`, `agent`, `model`, `prompt`. No repo, no branch check, no card.
- The prompt names: the brief text and depth, the owner's must-check URLs, linked items with title and summary, `product.md`, `workspace-map.md`, earlier **done** reports linked to the same items (to extend, not redo), the output folder and file name (`<dir>/B-n-<slug>.md`), and the closing command (`brief done … --report … --summary …`).
- A disabled role gives the PM fallback packet, as for item roles.
- **Item packets show research.** For `product`, `ux` and `architect`, a `Research:` line lists the reports of done briefs linked to the item or its parent (path and summary, at most 3). The role reads them as inputs.
- `dispatch F-n --role researcher` is refused with "research runs through a brief: `brief add --role researcher --for F-n`".
- A history line is written to memory like other dispatches, so `specflow usage` attributes the tokens.

## C4. The researcher role
`agents/researcher.md`: tools `Read, Grep, Glob, Bash, Write, Edit, WebSearch, WebFetch, Skill`. Same subagent contract as other roles (no user contact, questions through the CLI, report at most 15 lines). It never edits code, specs or `.specflow/*.json`.

`skills/research/SKILL.md` (role-contract headings). The method is what makes the output good:
1. **Frame.** Restate the question and the decision it serves. Read `product.md` and `workspace-map.md` so the study is about *our* product.
2. **Source plan.** The owner's named sites and competitors first. Then local-market products, then international ones for completeness. `quick` about 5 sources, `standard` about 12, `deep` 20 or more.
3. **Collect, with fallbacks for hard sites.** WebFetch. If a page is client-rendered or empty: search for the product's docs, help centre, app store listing, review sites (G2, Capterra, Techjockey), YouTube descriptions, pricing pages. As a last step use Bash to fetch the page's JavaScript bundle and pull its text strings (the method that worked for schoolmentor.ai). Never log in, never fill forms, never bypass a paywall.
4. **Write the report** with fixed sections:
   - `## Summary` (10 lines at most)
   - `## Question and scope`
   - `## Sources` (table: #, product or site, URL, accessed date, what it gave, reliability)
   - `## Feature catalogue` (module → features → which competitors have it, with source tags)
   - `## Fit with our product` (per module: already exists `[code]` from workspace-map, gap, or differentiator; how it would be added)
   - `## Recommended phasing` (MVP, P2, P3, with the reason for each placement)
   - `## Confidence and gaps` (what could not be verified, and why)
   - `## Open questions for the owner`
5. **Tag every claim.** Existing tags plus `[web:n]` (source row n in the table) and `[inferred]`. A feature with no source row is `[inferred]`.
6. **Budget.** Report about 25 KB at most. No raw page dumps.
7. **Close.** `brief done B-n --report <path> --summary "…"`; return the report path and the 3 most important findings.

[_shared/evidence-tags.md](../plugins/specflow/skills/_shared/evidence-tags.md) documents `[web:n]` and `[inferred]`.

## C5. The marketing role
`agents/marketing.md`: tools `Read, Grep, Glob, Write, Edit, WebSearch, WebFetch, Skill`. No Bash; it writes files only in its output folder.
`skills/marketing/SKILL.md` (role-contract headings):
- **Inputs:** `product.md`, done features (`specflow status` lists them), linked research reports, the brief. Audience, channel and tone come from the brief. If they are missing, the role records a question and does not guess.
- **Outputs:** Markdown or self-contained HTML in `<dir>/B-n-<slug>.<ext>`. The PM shares or publishes it (subagents cannot publish artifacts).
- **Must not:** promise features that are not `done` unless the brief says "future phase" and the text labels them so. No invented numbers, customers or testimonials. Product claims cite a feature id or a research row.
- **Formats covered:** pitch document, stakeholder summary or meeting notes, social post set, video script with shot list, landing-page copy with SEO title and description.

## C6. Config and setup
- `config.briefs = { researcher: { dir: "research" }, marketing: { dir: "marketing" } }`, filled by `fillTeamDefaults`, validated (relative path inside the workspace root).
- [skills/setup/SKILL.md](../plugins/specflow/skills/setup/SKILL.md) and `setup questions` gain two questions: "Turn on the marketing role?" (default no) and "Where should research reports go?" (default `research/`).

## C7. Skills and docs
- **Flow skill** ([skills/flow/SKILL.md](../plugins/specflow/skills/flow/SKILL.md)): a request that ends in a document rather than code (research, a pitch, notes, posts, a script) becomes `brief add`, then `dispatch B-n`. A question addressed to `research` becomes a brief with `--question`. The "keep lean" section says that web research always goes to the researcher. When the user wants a shareable page, the PM publishes the role's file.
- **Product skill:** for market or competitor input, ask with `question add --to research`; read the `Research:` reports listed in the packet before specifying.
- **Lifecycle reference:** a short "Briefs" paragraph and the two new roles in the role table.
- README (roles list and a briefs section), [docs/architecture.md](../docs/architecture.md) (roles, memory schema), CHANGELOG `[0.13.0]`, version in `package.json` and `.claude-plugin/plugin.json`.
- **Status and dashboard:** `specflow status` adds one line, `briefs: n open`. The dashboard data adds `briefs[]` (id, role, text, status, report path), shown as a small list. Nothing else changes.

## C8. Tests (`tests/briefs.test.mjs`)
- **BRF-1.** `brief add` validates role, `--for` ids and `--question`; ids increase as `B-1`, `B-2`.
- **BRF-2.** `dispatch B-1 --json` returns role `researcher`, agent `specflow:researcher`, a prompt with the output path and the `brief done` command, and the `--sources` URLs.
- **BRF-3.** Marketing disabled → `dispatch` of a marketing brief returns the PM fallback.
- **BRF-4.** `brief done` refuses a missing report file. With a linked question, the question is answered `--by research` and a decision is logged.
- **BRF-5.** A done brief linked to F-1 appears on the `Research:` line of `dispatch F-1` for product, and not for builder.
- **BRF-6.** `dispatch F-1 --role researcher` is refused with the brief hint.
- **BRF-7.** `question add --to research` is accepted. A config without the new keys validates and fills defaults.
- **Eval** `pm-routes-research`: a workspace with a focus item; the prompt is "research the features of <competitor> and how we could add them". Graders: a brief was added, the PM dispatched `specflow:researcher`, and the PM session made no WebSearch or WebFetch call.

`npm test` passes.

## C9. Manual check in Wali App
1. Set `briefs.researcher.dir` to `sales/findings`.
2. `brief add --role researcher --for F-207 --depth deep --sources https://schoolmentor.ai "ERP-3 modules (payroll, accounting, library, hostel, alumni, gate, Urdu/offline, analytics): what School Mentor and Pakistani competitors offer, and how WaliRides adds them"`.
3. Dispatch it. Compare the report with `school-erp-research.md` and `school-mentor-findings.md`: does it cover School Mentor's modules (from the bundle fallback), cite every source, and map each module to WaliRides? The owner judges whether it is "impressive" this time.
4. Dispatch product on F-207 and confirm the packet's `Research:` line names the report.

## C10. Optional measurement (after release)
Run `specflow usage --since <release date>` in Wali App after a week. Compare the PM session's share of tokens on days with research against the 41-52% baseline in [usage-findings.md](../docs/usage-findings.md), and count WebSearch or WebFetch calls made in the PM session (target: none).
