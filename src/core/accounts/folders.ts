import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Account } from '@shared/accounts';
import type { AgentProfileId } from '@shared/session';
import { folderKey } from '../store/recentFolders';

/** How each agent keeps a login: the variable that moves it, and the files that show one. */
export const ACCOUNT_HOME: Record<
  AgentProfileId,
  { variable: string; folder: string; login: string; marks: readonly string[] }
> = {
  'claude-code': {
    variable: 'CLAUDE_CONFIG_DIR',
    folder: '.claude',
    login: '.credentials.json',
    marks: ['.credentials.json', '.claude.json'],
  },
  codex: {
    variable: 'CODEX_HOME',
    folder: '.codex',
    login: 'auth.json',
    marks: ['auth.json'],
  },
};

const DISPLAY: Record<AgentProfileId, string> = { 'claude-code': 'Claude', codex: 'Codex' };

/** The same folder is always the same account: what was saved of it is found again. */
export function accountId(profile: AgentProfileId, folder: string): string {
  const hash = createHash('sha256')
    .update(`${profile}\n${folderKey(folder)}`)
    .digest('hex');
  return `${profile}-${hash.slice(0, 12)}`;
}

export function accountAt(profile: AgentProfileId, folder: string, name?: string): Account {
  const base = ACCOUNT_HOME[profile].folder;
  const suffix = path
    .basename(folder)
    .replace(new RegExp(`^\\${base}[-_.]?`, 'i'), '')
    .replace(/[-_.]+/g, ' ')
    .trim();
  return {
    id: accountId(profile, folder),
    profile,
    name: name || (suffix ? `${DISPLAY[profile]} ${suffix}` : DISPLAY[profile]),
    folder,
    command: '',
    reserve: false,
    hidden: false,
  };
}

/**
 * The accounts already on this computer: `~/.claude` and `~/.codex`, the folders a second account
 * usually gets (`~/.claude-work`), and the one the environment points at. Only the names of the
 * files are looked at; what is in a login is never read.
 */
export function findAccounts(home: string, env: NodeJS.ProcessEnv = process.env): Account[] {
  let names: string[] = [];
  try {
    names = fs.readdirSync(home);
  } catch {
    // No home to look in: only what the environment says.
  }
  const found = new Map<string, Account>();
  for (const profile of Object.keys(ACCOUNT_HOME) as AgentProfileId[]) {
    const { folder, variable, marks } = ACCOUNT_HOME[profile];
    const pattern = new RegExp(`^\\${folder}([-_.].+)?$`, 'i');
    const folders = names
      .filter((name) => pattern.test(name))
      .sort()
      .map((name) => path.join(home, name));
    if (env[variable]) folders.push(env[variable]);
    for (const dir of folders) {
      if (!marks.some((mark) => fs.existsSync(path.join(dir, mark)))) continue;
      const account = accountAt(profile, dir);
      if (!found.has(account.id)) found.set(account.id, account);
    }
  }
  return [...found.values()];
}

/** What is already known, plus what was found now. What the user named stays as they named it. */
export function mergeAccounts(known: readonly Account[], found: readonly Account[]): Account[] {
  return [...known, ...found.filter((f) => !known.some((k) => k.id === f.id))];
}

export function isSignedIn(account: Account): boolean {
  return fs.existsSync(path.join(account.folder, ACCOUNT_HOME[account.profile].login));
}

/**
 * The e-mail Claude Code shows in `/status`, from its settings file (not from the login). Codex
 * only has it inside the login, which is not read.
 */
export function loginOf(account: Account, home: string): string | null {
  if (account.profile !== 'claude-code') return null;
  const files = [path.join(account.folder, '.claude.json')];
  if (isDefaultHome(account, home)) files.unshift(path.join(home, '.claude.json'));
  for (const file of files) {
    try {
      const data = JSON.parse(fs.readFileSync(file, 'utf8')) as {
        oauthAccount?: { emailAddress?: unknown };
      };
      const email = data.oauthAccount?.emailAddress;
      if (typeof email === 'string' && email) return email.slice(0, 200);
    } catch {
      // Not there, or being written.
    }
  }
  return null;
}

function isDefaultHome(account: Account, home: string): boolean {
  return (
    folderKey(account.folder) === folderKey(path.join(home, ACCOUNT_HOME[account.profile].folder))
  );
}

/**
 * What makes the agent use the account. The default folder goes without the variable, unless the
 * environment points elsewhere: with it, Claude Code looks for its settings in another place.
 */
export function accountEnv(
  account: Account,
  home: string,
  env: NodeJS.ProcessEnv = process.env,
): Record<string, string> {
  const { variable } = ACCOUNT_HOME[account.profile];
  if (isDefaultHome(account, home) && !env[variable]) return {};
  return { [variable]: account.folder };
}

/** The account a conversation file belongs to. */
export function accountOfFile<T extends Account>(
  accounts: readonly T[],
  profile: AgentProfileId,
  file: string,
): T | null {
  const target = folderKey(file);
  return (
    accounts.find(
      (a) => a.profile === profile && target.startsWith(folderKey(a.folder + path.sep) + path.sep),
    ) ?? null
  );
}
