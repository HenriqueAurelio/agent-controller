// The environment of the user's own terminal, for an app that was not started from one.
import { randomBytes } from 'node:crypto';
import os from 'node:os';
import { DETACHED_ENV } from '../desktop/linuxDesktop';
import { isInternalVariable } from '../pty/env';
import { runInShell, type RunResult, type ShellRunOptions } from '../tools/ToolRunner';
import { readRegistryPath } from './windowsPath';

/** How long the shell may take to load the profile before the app goes on without it. */
export const USER_ENV_TIMEOUT_MS = 10_000;

/**
 * What a shell sets about itself, not about the user: the depth, the folder, the last command,
 * the prompt, the size of a terminal it does not have. `PSModulePath` is PowerShell 7's, and
 * handed to Windows PowerShell 5.1 it breaks the loading of its modules.
 */
const SHELL_OWN = new Set([
  'SHLVL',
  'PWD',
  'OLDPWD',
  '_',
  'PS1',
  'PS2',
  'PS4',
  'PROMPT',
  'COLUMNS',
  'LINES',
  'PSMODULEPATH',
]);

export interface UserEnvContext {
  platform: NodeJS.Platform;
  /** Whether it runs as the packaged app, not from `npm run dev`. */
  packaged: boolean;
  /** Whether it was started from a terminal. */
  stdoutIsTTY: boolean;
  env: NodeJS.ProcessEnv;
  testMode: boolean;
}

/**
 * Whether the environment the app got lacks what the user's shell sets. On Linux, started from
 * the menu, the app has the graphical session's environment, which never read `.bashrc` or
 * `.zshrc` (nvm, sdkman, bun, go). Started from a terminal it already has that terminal's: the copy
 * that let go of the terminal says so with `DETACHED_ENV`. On Windows it has the environment
 * Explorer had when the app opened, without what the PowerShell profile sets.
 */
export function shouldResolveUserEnv(context: UserEnvContext): boolean {
  const { platform, packaged, stdoutIsTTY, env, testMode } = context;
  if (testMode || !packaged) return false;
  if (platform === 'win32') return true;
  if (platform !== 'linux') return false;
  return !stdoutIsTTY && env[DETACHED_ENV] !== '1';
}

/** The line that prints every variable of the shell between two markers, one per NUL. */
export function envCommand(platform: NodeJS.Platform, marker: string): string {
  if (platform === 'win32') {
    const variables =
      '([Environment]::GetEnvironmentVariables().GetEnumerator() | ' +
      "ForEach-Object { $_.Key + '=' + $_.Value }) -join [char]0";
    return `[Console]::Out.Write('${marker}' + (${variables}) + '${marker}')`;
  }
  return `printf '%s' ${marker}; env -0; printf '%s' ${marker}`;
}

/**
 * The variables between the markers. Whatever the profile printed around them is left out; null
 * when the markers are not both there (the shell failed, or left before printing them).
 */
export function parseEnvOutput(output: string, marker: string): Record<string, string> | null {
  const start = output.indexOf(marker);
  const end = output.lastIndexOf(marker);
  if (start === -1 || end <= start) return null;
  const env: Record<string, string> = {};
  for (const entry of output.slice(start + marker.length, end).split('\0')) {
    // `=C:=C:\` is how cmd keeps the folder of each drive: no name, nothing of the user's.
    const equals = entry.indexOf('=');
    if (equals <= 0) continue;
    env[entry.slice(0, equals)] = entry.slice(equals + 1);
  }
  return env;
}

/** Only the variables that are the user's: not the shell's own, not the app's. */
export function userVariables(found: Record<string, string>): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [name, value] of Object.entries(found)) {
    if (SHELL_OWN.has(name.toUpperCase()) || isInternalVariable(name)) continue;
    env[name] = value;
  }
  return env;
}

/** Puts `found` into `target`; the names whose value changed. */
export function applyUserEnv(target: NodeJS.ProcessEnv, found: Record<string, string>): string[] {
  const changed: string[] = [];
  for (const [name, value] of Object.entries(found)) {
    if (target[name] === value) continue;
    target[name] = value;
    changed.push(name);
  }
  return changed;
}

/** `env` with its PATH, whatever the case of the name, replaced by `value`. */
function withPath(env: NodeJS.ProcessEnv, value: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [name, current] of Object.entries(env)) {
    if (current !== undefined && name.toUpperCase() !== 'PATH') result[name] = current;
  }
  result.Path = value;
  return result;
}

export interface ResolveUserEnvOptions {
  platform?: NodeJS.Platform;
  env?: NodeJS.ProcessEnv;
  timeoutMs?: number;
  /** Stand-ins for the tests. */
  run?: (command: string, options: ShellRunOptions) => Promise<RunResult>;
  registryPath?: (env: NodeJS.ProcessEnv) => Promise<string>;
}

export interface UserEnv {
  /** The user's variables, to put into the app's environment. */
  env: Record<string, string>;
  /** False when the shell did not answer: `env` has only what could be read without it. */
  complete: boolean;
  /** Why it is not complete. */
  reason?: string;
}

/**
 * The environment of a terminal opened now: the user's shell, started as their terminal starts it
 * (`$SHELL -i`, which reads `.bashrc` or `.zshrc`; PowerShell with the profile), prints its
 * variables once. On Windows the shell starts from the PATH Windows keeps now, as a new terminal
 * would. Never fails: without an answer from the shell, what there is goes on.
 */
export async function resolveUserEnv(options: ResolveUserEnvOptions = {}): Promise<UserEnv> {
  const platform = options.platform ?? process.platform;
  const env = options.env ?? process.env;
  let base: NodeJS.ProcessEnv = env;
  let known: Record<string, string> = {};
  if (platform === 'win32') {
    const path = await (options.registryPath ?? readRegistryPath)(env);
    if (path) {
      base = withPath(env, path);
      known = { Path: path };
    }
  }
  const marker = `__AURELIUM_ENV_${randomBytes(8).toString('hex')}__`;
  const result = await (options.run ?? runInShell)(envCommand(platform, marker), {
    cwd: os.homedir(),
    env: base,
    platform,
    timeoutMs: options.timeoutMs ?? USER_ENV_TIMEOUT_MS,
    maxOutputChars: 4 * 1024 * 1024,
  });
  // Out of time, it does not count even when it got to print: ending the tree ends the slow
  // command first, and the shell may go on to print a profile that did not run whole.
  const found = result.timedOut ? null : parseEnvOutput(result.stdout, marker);
  if (found) return { env: userVariables(found), complete: true };
  const reason = result.timedOut
    ? 'timeout'
    : (result.error ?? `exit ${result.exitCode}: ${result.stderr.trim().slice(-300)}`);
  return { env: known, complete: false, reason };
}
