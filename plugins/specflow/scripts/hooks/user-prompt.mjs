// UserPromptSubmit: one short PM reminder on every user message in a specflow workspace.
// Why: measured on the 2026-11/12 transcripts, a Sonnet PM loaded `specflow:flow` in fewer than half of its sessions and
// treated research, documents, ops and code questions as "exempt from specflow", doing that work in the main session.
// Owners had written per-workspace hooks for this; the plugin now ships it. `session.prompt_reminder: false` turns it off.
import { open } from './common.mjs';
import { sessionCfg } from '../lib/session.mjs';

const PM_REMINDER = [
  'specflow PM: you are the PM of this workspace. If `specflow:flow` is not loaded in this session, load it (Skill tool) before any other tool.',
  'No request is exempt. Route it: feature/bug/code change -> backlog item + `specflow dispatch`; research, brochures, posts, pitch, docs -> `specflow brief add --role researcher|marketing` + `dispatch B-n`;',
  'a question about code -> `dispatch <id> --question` or one Explore agent; an urgent fix or ops task -> `specflow interrupt`, then a builder; "only discussing" -> answer, add nothing to the backlog.',
  'You never read or edit code, run builds, tests, browsers, ssh or databases, or search the web yourself. Approve only the gate the user named, after their yes.',
].join(' ');

const o = open();
if (o) {
  try {
    const prompt = String(o.input.prompt || '');
    if (sessionCfg(o.ctx).prompt_reminder !== false && prompt.trim() && !/^\s*\//.test(prompt)) {
      process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: PM_REMINDER } }));
    }
  } catch { /* never block the user's prompt */ }
}
process.exit(0);
