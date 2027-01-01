// Runs a Node script whose windows must not show up on the screen of who is at the computer: the
// interface tests and the measurements open dozens of them, and each one would take the focus.
//
//   node tools/in-background.mjs <script> [arguments]
//
// Windows: a desktop of its own (tools/hidden-desktop.ps1). Linux: a virtual screen (xvfb-run),
// when it is installed. AURELIUM_VISIBLE=1 shows the windows; the CI has nobody to disturb.
import { spawn, spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
if (args.length === 0) {
  console.error('uso: node tools/in-background.mjs <script> [argumentos]');
  process.exit(2);
}

const env = { ...process.env };
let command = [process.execPath, ...args];

/** An argument as CommandLineToArgvW reads it back. */
const quoteWindows = (arg) =>
  /^[^\s"]+$/.test(arg) ? arg : `"${arg.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, '$1$1')}"`;

if (!process.env.CI && process.env.AURELIUM_VISIBLE !== '1') {
  if (process.platform === 'win32') {
    env.HIDDEN_DESKTOP_COMMAND = command.map(quoteWindows).join(' ');
    const script = path.join(here, 'hidden-desktop.ps1');
    command = ['powershell.exe', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script];
  } else if (spawnSync('xvfb-run', ['--help'], { stdio: 'ignore' }).error === undefined) {
    command = ['xvfb-run', '-a', ...command];
  } else {
    console.warn('xvfb-run não encontrado: as janelas vão aparecer na tela.');
  }
}

// The tests give way to whatever the person is doing. Not the measurements: it would change them.
if (!process.env.CI && args[0].includes('playwright')) {
  os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL);
}

const child = spawn(command[0], command.slice(1), { env, stdio: 'inherit' });
child.on('error', (err) => {
  console.error(err.message);
  process.exit(1);
});
child.on('exit', (code, signal) => process.exit(signal ? 1 : (code ?? 1)));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
