#!/usr/bin/env node
// specflow CLI dispatcher: the only sanctioned way to mutate lifecycle state. Zero dependencies.
import path from 'node:path';
import { UserError, findRoot, load, requireRoot } from './lib/state.mjs';
import { brief } from './lib/render.mjs';
import { MIN_NODE, frameworkVersion, nodeOk } from './lib/runtime.mjs';
import { emit, io, parseArgs } from './commands/io.mjs';
import { cmdInit, cmdScan, doctor, renderDoctor } from './commands/init.mjs';
import { cmdBlocker, cmdDep, cmdFeature, cmdRepo } from './commands/feature.mjs';
import { cmdBranches, cmdCheck, cmdGate, cmdStage } from './commands/stage.mjs';
import { cmdEvidence, cmdVerify } from './commands/verify.mjs';
import { cmdNext, cmdStatus, cmdValidate } from './commands/views.mjs';
import { cmdIntake, cmdIssue, cmdQuestion, cmdSlice } from './commands/work.mjs';
import { cmdCheckpoint, cmdFocus, cmdInterrupt, cmdMilestone, cmdResume, cmdRework } from './commands/flow.mjs';
import { cmdDecision, cmdLesson, cmdPref } from './commands/memory.mjs';
import { cmdRelease } from './commands/release.mjs';
import { cmdDeliver } from './commands/deliver.mjs';
import { cmdDispatch } from './commands/dispatch.mjs';
import { cmdSetup } from './commands/setup.mjs';
import { cmdTeam } from './commands/team.mjs';
import { cmdUpgrade } from './commands/upgrade.mjs';
import { cmdInstall, cmdUninstall } from './commands/install.mjs';
import { cmdUsage } from './commands/usage.mjs';
import { cmdDashboard } from './commands/dashboard.mjs';
import { BRIEF_SUBS, cmdBriefs } from './commands/brief.mjs';
import { dashboardCfg } from './lib/state.mjs';
import { writeDashboard } from './lib/dashboard.mjs';

const HELP = `specflow <command>   (alias: sflow)
  init [--root-is-repo] | scan | doctor | validate | brief (session brief) | upgrade [--apply] | --version
  install [--scope project|user|local] [--dir path] [--source path|owner/repo] [--fix-legacy] | uninstall [--scope s] [--dir path] [--remove-marketplace]
  status [id] [--all] | next [--all]        (hide done/dropped; honour the current milestone)
  repo set <name> [--test c --build c --lint c --purpose s --stack a,b --ui true|false --confirm --deploy-order n]
  feature add --title s [--priority P2 --mvp --repos a,b --summary s --value s --risk low|med|high --ui true|false]
  feature set <id> title|summary|value|priority|risk|mvp|ui|repos|lane|milestone|tags|size_waiver <v>
  feature link|activate <id> ...   feature drop <id> --reason s | feature restore <id>
  slice add <feature> --title s [--repos a,b --summary s --value s]
  issue add "<text>" [--kind bug|debt|chore --from id --repos a,b --priority P --milestone m] | issue list
  intake <file> [--kind feature|bug|debt|chore --title s --repos a,b --priority P]
  question add "<text>" [--feature id --to user|product|architect|ux|build|verify|research] | question answer Q-n "<answer>" [--by who] | question list [--open --feature id]
  dep add|rm <id> <dep> --type t   blocker add|resolve <id> ...
  stage set <id> <stage> [--reason s]  gate approve|required <id> [gate]  check tasks|size <id>
  rework start <id> --reason s | rework close <id>
  focus [id | --clear]   interrupt "<text>" [--kind bug|chore --repos a,b]   resume   milestone [set <name> | clear]
  checkpoint <id> [--note s] [--next s]
  pref set <key> <value> [--by role] | pref list | pref rm <key>
  decision add "<question>" "<answer>" [--feature id --by who] | decision list [--feature id --limit n]
  lesson add "<text>" [--from id] | lesson list [--status s] | lesson promote|reject L-n
  team [show] | team set <role> [--model m --enabled true|false] | team set --communication short|normal|detailed | team set --workflow feature|task | team set --task-models true|false
  team lead add <name> --repos a,b | team lead rm <name> | team generate
  setup questions | setup apply --answers <file.json> | setup status   (the setup interview as data; the setup skill asks the questions)
  brief add --role researcher|marketing "<text>" [--for F-1 --question Q-n --depth quick|standard|deep --sources url,url] | brief list [--open] | brief show B-n | brief done B-n --report path --summary s | brief drop B-n --reason s
                    (work that ends in a document: research, pitch, notes; dispatch it like an item)
  dispatch <id> [--role r --repo name --question Q-n]   (packet for the PM: agent, model, prompt to spawn; dispatch B-n for a brief)
  deliver <id> [--dry-run] | deliver status <id> | deliver merge <id>   (push the branch, open or update ONE PR per repo; merge only in push-pr-merge mode)
  release step add <name> --run c [--repo r --kind deploy|migrate|restart|smoke|other --approval ask|none --timeout s --post] | release step rm <name> [--post] | release step list | release set --by-ai true|false [--require-merged true|false]
  release plan <id> | release run <id> [--step name --again] | release verify <id>   (release pipeline; run and verify only when release.by_ai is on)
  usage [id] [--since date --all --transcripts dir]   (tokens per item and role, read from Claude Code transcripts)
  dashboard [--open] [--out dir]   (readable progress page in .specflow/cache/dashboard/; kept current automatically after every state change)
  branches create <id>  verify run <id> --repo r [--kind k]  evidence add <id> --kind k --result r --note s
All commands accept --json.`;


function main() {
  if (!nodeOk()) throw new UserError(`specflow requires Node.js >= ${MIN_NODE} (found ${process.env.SPECFLOW_FAKE_NODE_MAJOR || process.versions.node}).`);
  const args = parseArgs(process.argv.slice(2));
  io.json = !!args.flags.json;
  const cmd = args._.shift();
  if (args.flags.version || cmd === 'version') { console.log(`specflow ${frameworkVersion()}`); return; }
  if (!cmd || cmd === 'help' || args.flags.help) { console.log(HELP); return; }
  if (cmd === 'init') return cmdInit(args);
  // install/uninstall work on a Claude project, not on a specflow workspace, so they need no .specflow/.
  if (cmd === 'install') return cmdInstall(args);
  if (cmd === 'uninstall') return cmdUninstall(args);
  if (cmd === 'brief' && !BRIEF_SUBS.includes(args._[0])) {
    const root = args.flags.root ? path.resolve(args.flags.root) : findRoot(process.cwd());
    if (!root) { console.log('No .specflow/ workspace here. Run `specflow init` to set one up.'); return; }
    const lines = brief(load(root));
    return emit({ lines }, lines.join('\n'));
  }
  const root = args.flags.root ? path.resolve(args.flags.root) : requireRoot();
  const ctx = load(root);
  const commands = {
    scan: cmdScan,
    doctor: (a, c) => { const d = doctor(c); emit(d, renderDoctor(d)); if (d.some((x) => !x.ok && x.name === 'state validation')) process.exitCode = 1; },
    repo: cmdRepo, feature: cmdFeature, dep: cmdDep, blocker: cmdBlocker, stage: cmdStage, gate: cmdGate, check: cmdCheck,
    branches: cmdBranches, verify: cmdVerify, evidence: cmdEvidence, status: cmdStatus, next: cmdNext, validate: cmdValidate, upgrade: cmdUpgrade, slice: cmdSlice, issue: cmdIssue, question: cmdQuestion, intake: cmdIntake, pref: cmdPref, decision: cmdDecision, lesson: cmdLesson, checkpoint: cmdCheckpoint, rework: cmdRework, focus: cmdFocus, interrupt: cmdInterrupt, resume: cmdResume, milestone: cmdMilestone, team: cmdTeam, dispatch: cmdDispatch, setup: cmdSetup, deliver: cmdDeliver, release: cmdRelease, usage: cmdUsage, dashboard: cmdDashboard, brief: cmdBriefs,
  };
  const fn = commands[cmd];
  if (!fn) throw new UserError(`Unknown command "${cmd}". Run \`specflow help\`.`);
  fn(args, ctx);
  // Keep the progress page current: one regeneration per command that saved state. Never changes output or exit code.
  if (ctx.dirty && cmd !== 'dashboard' && dashboardCfg(ctx).enabled) { try { writeDashboard(ctx); } catch { /* best effort */ } }
}

try {
  main();
} catch (e) {
  if (e instanceof UserError) { console.error(e.message); process.exit(1); }
  console.error(`internal error: ${e.stack || e}`);
  process.exit(2);
}
