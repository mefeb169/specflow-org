// Usage: node timeline.mjs <Wali-app|madfit|HJI-source> <session-id-prefix> [max result chars]
// timeline of a main session: user msgs, assistant text, tool calls (condensed), selected tool results
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os';
const [ws, id, maxRes = '200'] = process.argv.slice(2);
const dir = path.join(os.homedir(), '.claude/projects', 'd--Work-' + ws);
const f = fs.readdirSync(dir).find((n) => n.startsWith(id) && n.endsWith('.jsonl'));
const one = (s, n) => String(s).replace(/\s+/g, ' ').slice(0, n);
for (const l of fs.readFileSync(path.join(dir, f), 'utf8').split('\n')) {
  let j; try { j = JSON.parse(l); } catch { continue; }
  if (j.isSidechain) continue;
  const content = Array.isArray(j.message?.content) ? j.message.content : [];
  if (j.type === 'user') {
    if (typeof j.message?.content === 'string') console.log('USER: ' + one(j.message.content, 300));
    for (const c of content) {
      if (c.type === 'text') console.log('USER: ' + one(c.text, 300));
      if (c.type === 'tool_result') { const t = Array.isArray(c.content) ? c.content.map((x) => x.text || '[img]').join('') : String(c.content || ''); console.log('   <- ' + (c.is_error ? 'ERR ' : '') + one(t, +maxRes)); }
    }
  } else if (j.type === 'assistant') {
    for (const c of content) {
      if (c.type === 'text' && c.text.trim()) console.log('PM: ' + one(c.text, 400));
      if (c.type === 'tool_use') { const i = c.input || {}; let d = i.command || i.file_path || i.pattern || i.skill || ''; if (c.name === 'Agent') d = `[${i.subagent_type} model=${i.model}] ${one(i.description,60)} :: ${one(i.prompt, 250)}`; if (c.name === 'AskUserQuestion') d = one(JSON.stringify(i.questions), 300); console.log(`  -> ${c.name}: ${one(d, 400)}`); }
    }
  }
}
