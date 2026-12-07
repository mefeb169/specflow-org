// Usage: node pmbehave.mjs <since YYYY-MM-DD> [sonnet|opus: dump user messages]; PER=sonnet for per-session rows.
// PM behaviour by main-session model: rule breaks of skills/flow/SKILL.md, per session.
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os';
const since = process.argv[2] || '2026-11-16';
const dump = process.argv[3]; // optional: 'users' to print user msgs of sonnet sessions
const rows = [];
for (const d of ['d--Work-Wali-app', 'd--Work-madfit', 'd--Work-HJI-source']) {
  const dir = path.join(os.homedir(), '.claude/projects', d);
  for (const n of fs.readdirSync(dir).filter((x) => x.endsWith('.jsonl'))) {
    const lines = fs.readFileSync(path.join(dir, n), 'utf8').split('\n');
    const s = { ws: d.replace('d--Work-', ''), id: n.slice(0, 8), models: {}, c: {}, users: [], ts: '' };
    const inc = (k, v = 1) => (s.c[k] = (s.c[k] || 0) + v);
    let askedSinceGate = false, userSinceGate = false; const seenMsg = new Set();
    for (const l of lines) {
      let j; try { j = JSON.parse(l); } catch { continue; }
      if (j.isSidechain) continue;
      if (!s.ts && j.timestamp) s.ts = j.timestamp.slice(0, 10);
      const content = Array.isArray(j.message?.content) ? j.message.content : [];
      if (j.type === 'assistant') {
        const m = j.message?.model; if (m && m !== '<synthetic>' && !seenMsg.has(j.message.id)) { seenMsg.add(j.message.id); s.models[m] = (s.models[m] || 0) + 1; inc('turns'); }
        for (const c of content) {
          if (c.type !== 'tool_use') continue;
          const i = c.input || {}; const cmd = String(i.command || '');
          if (c.name === 'Skill') inc('skill:' + i.skill);
          if (['Read', 'Grep', 'Glob'].includes(c.name)) { const p = String(i.file_path || i.path || ''); if (/\.specflow[\\/]handoff|handoff/.test(p)) inc('read:handoff'); else inc('read:other'); }
          if (['Edit', 'Write', 'NotebookEdit'].includes(c.name)) { const p = String(i.file_path || ''); inc(/\.specflow/.test(p) ? 'edit:specflow' : /specs?[\\/]|\.md$/.test(p) ? 'edit:docs' : 'edit:code'); }
          if (/WebSearch|WebFetch/.test(c.name)) inc('web');
          if (c.name === 'AskUserQuestion') { inc('ask'); askedSinceGate = true; }
          if (c.name === 'Agent' || c.name === 'Task') {
            const t = String(i.subagent_type || 'general-purpose');
            inc(/specflow/.test(t) ? 'agent:role' : t === 'Explore' ? 'agent:explore' : 'agent:other');
            if (/specflow/.test(t) && !i.model) inc('agent:role-no-model');
          }
          if (c.name === 'Bash' || c.name === 'PowerShell') {
            if (/specflow/.test(cmd)) inc('cli');
            if (/(specflow(\.mjs)?"?|sflow|\$S|\$SF)\s+dispatch/.test(cmd)) inc('dispatch');
            if (/gate approve/.test(cmd)) { inc('gate'); if (!askedSinceGate && !userSinceGate) inc('gate:unasked'); askedSinceGate = false; userSinceGate = false; }
            if (/stage set/.test(cmd)) inc('stage set');
            if (/\b(cat|head|tail|sed -n|Get-Content|type)\b/.test(cmd) && !/specflow/.test(cmd)) inc('shell-read');
            if (/\b(npm|pnpm|yarn|flutter|dart|pytest|jest|vitest|tsc|gradle|dotnet)\b/.test(cmd)) inc('pm-ran-build/test');
            if (/git (push|commit)|gh pr/.test(cmd)) inc('pm-git-out');
          }
        }
      } else if (j.type === 'user') {
        const texts = typeof j.message?.content === 'string' ? [j.message.content] : content.filter((c) => c.type === 'text').map((c) => c.text);
        for (const t of texts) if (t && !/^<(system-reminder|command|local-command|task-notification)/.test(t.trim()) && !/^\[Request interrupted/.test(t) && !/Caveat:/.test(t)) { s.users.push(t.slice(0, 400)); userSinceGate = true; }
        for (const c of content) if (c.type === 'tool_result') {
          const t = Array.isArray(c.content) ? c.content.map((x) => x.text || '').join('') : String(c.content || '');
          if (/hook.*(denied|blocked)|PreToolUse.*(deny|block)|specflow guard|blocked by/i.test(t)) inc('hook-block');
          if (/refus|cannot advance|not ready|criteria not met/i.test(t) && t.length < 3000) inc('cli-refusal');
          if (c.is_error) inc('tool-error');
        }
      }
    }
    if (s.ts < since || !s.c.turns) continue;
    const top = Object.entries(s.models).sort((a, b) => b[1] - a[1])[0]?.[0] || '?';
    s.model = /sonnet/.test(top) ? 'sonnet' : /opus/.test(top) ? 'opus' : top;
    rows.push(s);
  }
}
const keys = ['turns', 'cli', 'dispatch', 'agent:role', 'agent:explore', 'agent:other', 'agent:role-no-model', 'read:other', 'shell-read', 'edit:code', 'edit:docs', 'edit:specflow', 'web', 'pm-ran-build/test', 'pm-git-out', 'gate', 'gate:unasked', 'ask', 'hook-block', 'cli-refusal', 'tool-error', 'skill:specflow:flow'];
for (const m of ['opus', 'sonnet']) {
  const R = rows.filter((r) => r.model === m);
  const tot = {}; for (const r of R) for (const k of keys) tot[k] = (tot[k] || 0) + (r.c[k] || 0);
  const per100 = (k) => ((100 * tot[k]) / tot.turns).toFixed(1);
  console.log(`\n## ${m}: ${R.length} sessions, ${tot.turns} turns, ${R.reduce((a, r) => a + r.users.length, 0)} user msgs`);
  for (const k of keys) console.log(`  ${k.padEnd(22)} ${String(tot[k]).padStart(5)}  per100turns ${per100(k).padStart(6)}  sessions>0 ${R.filter((r) => r.c[k]).length}`);
}
if (dump) for (const r of rows.filter((r) => r.model === dump)) { console.log(`\n=== ${r.ws} ${r.id} ${r.ts} turns=${r.c.turns}`); for (const u of r.users) console.log(' > ' + u.replace(/\s+/g, ' ')); }
if (process.env.PER) for (const r of rows.filter((r) => r.model === process.env.PER)) { const c = r.c; console.log(`${r.ws.padEnd(10)} ${r.id} ${r.ts} t=${c.turns} flow=${c['skill:specflow:flow']||0} disp=${c.dispatch||0} role=${c['agent:role']||0} nomodel=${c['agent:role-no-model']||0} other=${c['agent:other']||0} read=${c['read:other']||0} shread=${c['shell-read']||0} editcode=${c['edit:code']||0} editsf=${c['edit:specflow']||0} build=${c['pm-ran-build/test']||0} git=${c['pm-git-out']||0} gate=${c.gate||0} unasked=${c['gate:unasked']||0}`); }
