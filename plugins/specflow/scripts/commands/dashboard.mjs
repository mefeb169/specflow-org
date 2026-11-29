import { spawn } from 'node:child_process';
import { writeDashboard } from '../lib/dashboard.mjs';
import { emit } from './io.mjs';

function openFile(file) {
  const [cmd, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '""', file]] : process.platform === 'darwin' ? ['open', [file]] : ['xdg-open', [file]];
  try { spawn(cmd, args, { detached: true, stdio: 'ignore' }).on('error', () => {}).unref(); } catch { /* the path is printed anyway */ }
}

export function cmdDashboard(args, ctx) {
  const out = typeof args.flags.out === 'string' ? args.flags.out : undefined;
  const file = writeDashboard(ctx, { out });
  if (args.flags.open) openFile(file);
  emit({ path: file }, `Dashboard written: ${file}${args.flags.open ? ' (opening)' : '\nOpen it in a browser, or run `specflow dashboard --open`.'}`);
}
