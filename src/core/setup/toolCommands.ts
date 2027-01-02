// How each program is found and installed on each system. The installers are the official ones.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { SetupTool } from '@shared/setup';
import { addInstallFolders, findOnPath } from '../agents';
import type { ProgramCommand } from '../pty/OneProgram';

export interface ToolCommands {
  /** What runs the program, before its arguments; null when it is not installed. */
  find(tool: SetupTool): readonly [string, ...string[]] | null;
  /** What installs or prepares it; null when this system gives no way to. */
  install(tool: SetupTool): ProgramCommand | null;
  /** Tailscale for Windows stays in the network only while its own icon is open. */
  openClient(): void;
}

const WINGET_ID: Record<SetupTool, string> = { tailscale: 'Tailscale.Tailscale', git: 'Git.Git' };

/**
 * winget comes with Windows, and checks what it downloads against the published hash. It is an
 * alias no `stat` can follow, so it is looked for where Windows puts it.
 */
export function wingetCommand(
  tool: SetupTool,
  env: NodeJS.ProcessEnv = process.env,
): ProgramCommand | null {
  const file = path.join(env.LOCALAPPDATA ?? '', 'Microsoft', 'WindowsApps', 'winget.exe');
  if (!fs.lstatSync(file, { throwIfNoEntry: false })) return null;
  const args = ['install', '--id', WINGET_ID[tool], '--exact', '--source', 'winget', '--silent'];
  args.push('--accept-source-agreements', '--accept-package-agreements');
  return { file, args: [...args, '--disable-interactivity'] };
}

/** Installs Tailscale when it is missing, and lets this user run it without being root. */
const LINUX_TAILSCALE = `set -e
if ! command -v tailscale >/dev/null; then
  script=$(mktemp)
  if command -v curl >/dev/null; then curl -fsSL https://tailscale.com/install.sh -o "$script"
  else wget -qO "$script" https://tailscale.com/install.sh; fi
  sh "$script"
  rm -f "$script"
fi
tailscale set --operator="$1"`;

/** With the window of the system that asks for the password; the app never sees it. */
export function linuxCommand(
  tool: SetupTool,
  user: string,
  has: (name: string) => string | null = findOnPath,
): ProgramCommand | null {
  const pkexec = has('pkexec');
  if (!pkexec) return null;
  // Its own way of asking, in the terminal, would wait for a password nobody can see it ask for.
  const root = (...args: string[]) => ({
    file: pkexec,
    args: ['--disable-internal-agent', ...args],
  });
  if (tool === 'tailscale') return root('/bin/sh', '-c', LINUX_TAILSCALE, 'aurelium', user);
  const apt = has('apt-get');
  return apt ? root(apt, 'install', '-y', 'git') : null;
}

export function systemTools(): ToolCommands {
  const windows = process.platform === 'win32';
  const tailscaleFolder = path.join(process.env.ProgramFiles ?? 'C:\\Program Files', 'Tailscale');
  return {
    find(tool) {
      if (tool === 'git') addInstallFolders();
      const installed = path.join(tailscaleFolder, 'tailscale.exe');
      if (tool === 'tailscale' && windows && fs.existsSync(installed)) return [installed];
      const file = findOnPath(tool);
      return file ? [file] : null;
    },
    install: (tool) => (windows ? wingetCommand(tool) : linuxCommand(tool, os.userInfo().username)),
    openClient() {
      const client = path.join(tailscaleFolder, 'tailscale-ipn.exe');
      if (!windows || !fs.existsSync(client)) return;
      spawn(client, { detached: true, stdio: 'ignore' })
        .on('error', () => {})
        .unref();
    },
  };
}
