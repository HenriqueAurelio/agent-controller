// The PATH as Windows keeps it now, which a process started earlier does not see.
import { execFile } from 'node:child_process';

/** Where Windows keeps the PATH: the machine's, then the user's, joined in this order. */
const REG_KEYS = [
  'HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment',
  'HKCU\\Environment',
];

/** The value of `Path` in what `reg query <key> /v Path` printed. */
export function parseRegPath(output: string): string {
  const match = /^\s*Path\s+REG_(?:EXPAND_)?SZ\s+(.*?)\s*$/im.exec(output);
  return match?.[1] ?? '';
}

/** `%USERPROFILE%\bin` with the variables of `env`; an unknown one stays as written. */
export function expandWindowsVars(value: string, env: NodeJS.ProcessEnv): string {
  const byName = new Map(Object.entries(env).map(([k, v]) => [k.toLowerCase(), v]));
  return value.replace(/%([^%]+)%/g, (all, name: string) => byName.get(name.toLowerCase()) ?? all);
}

function readRegPath(key: string): Promise<string> {
  return new Promise((resolve) => {
    execFile(
      'reg',
      ['query', key, '/v', 'Path'],
      { windowsHide: true, timeout: 5000 },
      (error, stdout) => resolve(error ? '' : parseRegPath(stdout)),
    );
  });
}

/**
 * The PATH a terminal opened now would get: the machine's and the user's, expanded with `env`.
 * Empty when the registry could not be read.
 */
export async function readRegistryPath(env: NodeJS.ProcessEnv): Promise<string> {
  return (await Promise.all(REG_KEYS.map(readRegPath)))
    .filter(Boolean)
    .map((path) => expandWindowsVars(path, env))
    .join(';');
}
