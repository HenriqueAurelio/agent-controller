import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AgentAvailability } from '@shared/agents';
import { isBatchFile } from '../pty/windowsArgs';
import type { AgentProfile } from './profiles';

/** Finds an executable on the PATH, honouring PATHEXT on Windows. */
export function findOnPath(name: string, env: NodeJS.ProcessEnv = process.env): string | null {
  const isWindows = process.platform === 'win32';
  const pathValue = env.PATH ?? env.Path ?? '';
  const extensions = isWindows
    ? (env.PATHEXT ?? '.COM;.EXE;.BAT;.CMD').split(';').filter(Boolean)
    : [''];
  // An .exe wins over a shim of the same name in the same folder.
  const ordered = isWindows
    ? [...extensions].sort((a, b) => Number(isBatchFile(a)) - Number(isBatchFile(b)))
    : extensions;
  for (const dir of pathValue.split(path.delimiter)) {
    if (!dir) continue;
    for (const ext of ordered) {
      const candidate = path.join(dir, name + ext.toLowerCase());
      try {
        if (!fs.statSync(candidate).isFile()) continue;
        if (!isWindows) fs.accessSync(candidate, fs.constants.X_OK);
        return candidate;
      } catch {
        // Not here.
      }
    }
  }
  return null;
}

/**
 * Adds to the PATH the folders the installers of the agents and of git use. An agent installed with the app
 * open is not on the PATH the app got, and the installer of Claude Code for Windows leaves the
 * PATH to the user. They go last: what the user set comes first.
 */
export function addInstallFolders(env: NodeJS.ProcessEnv = process.env, home = os.homedir()): void {
  const folders = [path.join(home, '.local', 'bin')];
  if (process.platform === 'win32' && env.LOCALAPPDATA) {
    folders.push(path.join(env.LOCALAPPDATA, 'Programs', 'OpenAI', 'Codex', 'bin'));
    folders.push(path.join(env.LOCALAPPDATA, 'Programs', 'Git', 'cmd'));
    if (env.ProgramFiles) folders.push(path.join(env.ProgramFiles, 'Git', 'cmd'));
  }
  const name = Object.keys(env).find((key) => key.toUpperCase() === 'PATH') ?? 'PATH';
  const current = (env[name] ?? '').split(path.delimiter).filter(Boolean);
  const has = new Set(current.map((dir) => path.resolve(dir).toLowerCase()));
  const missing = folders.filter((dir) => !has.has(dir.toLowerCase()) && fs.existsSync(dir));
  if (missing.length) env[name] = [...current, ...missing].join(path.delimiter);
}

export function parseVersion(text: string): string | null {
  return /(\d+)\.(\d+)\.(\d+)/.exec(text)?.[0] ?? null;
}

export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff < 0 ? -1 : 1;
  }
  return 0;
}

function readVersion(file: string, args: string[]): Promise<string | null> {
  return new Promise((resolve) => {
    // A .cmd shim only runs through the shell, which needs the path quoted.
    const viaShell = isBatchFile(file);
    const child = execFile(
      viaShell ? `"${file}"` : file,
      args,
      { timeout: 10000, windowsHide: true, shell: viaShell },
      (_err, stdout, stderr) => resolve(parseVersion(`${stdout}\n${stderr}`)),
    );
    child.stdin?.end();
  });
}

export function classifyAvailability(
  profile: AgentProfile,
  found: { path: string; version: string | null } | null,
): AgentAvailability {
  const base = {
    profile: profile.id,
    displayName: profile.displayName,
    executable: profile.executable,
    minVersion: profile.minVersion,
    lastTestedVersion: profile.lastTestedVersion,
    installCommand: profile.installCommand,
  };
  if (!found) {
    return { ...base, status: 'missing', usable: false };
  }
  const { path: file, version } = found;
  if (version && compareVersions(version, profile.minVersion) < 0) {
    return {
      ...base,
      status: 'outdated',
      usable: true,
      path: file,
      version,
    };
  }
  if (version && compareVersions(version, profile.lastTestedVersion) > 0) {
    return {
      ...base,
      status: 'newer-than-tested',
      usable: true,
      path: file,
      version,
    };
  }
  return { ...base, status: 'ok', usable: true, path: file, version: version ?? undefined };
}

export async function detectAgent(
  profile: AgentProfile,
  env: NodeJS.ProcessEnv = process.env,
): Promise<AgentAvailability> {
  const file = findOnPath(profile.executable, env);
  if (!file) return classifyAvailability(profile, null);
  const version = await readVersion(file, profile.versionArgs);
  return classifyAvailability(profile, { path: file, version });
}
