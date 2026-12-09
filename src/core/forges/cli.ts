// Where the command-line tools of the services (gh, glab) are, even when the PATH is old.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { readRegistryPath } from '../env/windowsPath';

/** The file of `name` in the folders of a Windows `path` (split by `;`), trying each extension. */
export function findOnPath(
  name: string,
  path: string,
  extensions: readonly string[],
  exists: (file: string) => boolean = existsSync,
): string | null {
  for (const dir of path.split(';')) {
    if (!dir.trim()) continue;
    for (const ext of extensions) {
      const file = join(dir.trim(), name + ext);
      if (exists(file)) return file;
    }
  }
  return null;
}

/** How long a tool that was found nowhere stays not found before the registry is read again. */
const MISS_MS = 30_000;

const found = new Map<string, string>();
const missedAt = new Map<string, number>();

/**
 * The command to spawn for `name`. A process inherits the PATH of whoever started it: on Windows,
 * a tool installed after the app, or after the editor whose terminal started the app, is not on
 * it until everything restarts. So, when the inherited PATH lacks the tool, the one Windows keeps
 * now is read. When it is nowhere, `name` itself: spawning it fails as "not installed".
 */
export async function resolveCli(name: string, env = process.env): Promise<string> {
  if (process.platform !== 'win32') return name;
  const known = found.get(name);
  if (known && existsSync(known)) return known;
  const extensions = (env.PATHEXT ?? '.COM;.EXE;.BAT;.CMD')
    .split(';')
    .filter((ext) => /^\.(exe|cmd|bat|com)$/i.test(ext));
  if (findOnPath(name, env.Path ?? env.PATH ?? '', extensions)) return name;
  if (Date.now() - (missedAt.get(name) ?? -Infinity) < MISS_MS) return name;
  const fresh = await readRegistryPath(env);
  const file = findOnPath(name, fresh, extensions);
  if (!file) {
    missedAt.set(name, Date.now());
    return name;
  }
  found.set(name, file);
  return file;
}
