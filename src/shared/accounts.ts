// The accounts of each provider (ADR 0037): a folder where the agent keeps a login of its own. The
// app never reads the login itself, only which folders have one and how much of the plan is spent.
import { sanitizeAgentCommand } from './agents';
import { AGENT_PROFILE_IDS, type AgentProfileId } from './session';

export interface Account {
  id: string;
  profile: AgentProfileId;
  name: string;
  /** What the agent takes as its home: `CLAUDE_CONFIG_DIR` or `CODEX_HOME`. */
  folder: string;
  /** What its sessions run in place of the agent. Empty: the command of the preferences. */
  command: string;
  /** May take over, without asking, the sessions of an account that ran out. */
  reserve: boolean;
  /** Left out of the lists by the user; kept, or the next detection would bring it back. */
  hidden: boolean;
}

/** What to do when the account of a session runs out. */
export type AccountSwitchMode = 'off' | 'ask' | 'auto';

/** One limit of the plan. */
export interface LimitWindow {
  usedPct: number;
  /** When it starts over, in epoch milliseconds; null when the agent did not say. */
  resetsAt: number | null;
}

export interface AccountLimits {
  /** The short window (5 hours). */
  session: LimitWindow | null;
  weekly: LimitWindow | null;
  /** When the agent said it. */
  at: number;
}

/** The agent refused a request because the plan ran out. */
export interface LimitHit {
  at: number;
  resetsAt: number | null;
}

export interface AccountView extends Account {
  /** The e-mail the agent shows as logged in, when it records one outside the login. */
  login: string | null;
  signedIn: boolean;
  limits: AccountLimits | null;
}

/** A session stopped because its account ran out. */
export interface ExhaustedSession {
  accountId: string;
  resetsAt: number | null;
  /** The account that can go on with it: the one with the most left. */
  suggestion: string | null;
}

export interface AccountsState {
  accounts: AccountView[];
  exhausted: Record<string, ExhaustedSession>;
}

export const EMPTY_ACCOUNTS_STATE: AccountsState = { accounts: [], exhausted: {} };
/** What the user asked to connect (ADR 0041). */
export interface ConnectRequest {
  profile: AgentProfileId;
  /** Sign in again in this account; without it, one more. */
  accountId?: string;
  /** Of one more account. Empty: the folder the agent uses by itself. */
  name?: string;
  /** Install the agent first when it is missing: only after the user saw the command. */
  install?: boolean;
  /** Authorize with a code typed in the page, for when the browser cannot reach the agent. */
  device?: boolean;
}

export type ConnectStep = 'starting' | 'missing' | 'installing' | 'waiting' | 'done' | 'failed';

export interface ConnectState {
  profile: AgentProfileId;
  accountId: string | null;
  step: ConnectStep;
  /** The page of the provider that authorizes, for when the browser did not open by itself. */
  url: string | null;
  /** The code to type in that page. */
  code: string | null;
  /** `missing`: the command that installs. `failed`: what the program said. */
  detail: string;
}

export const CONNECT_CODE_LIMIT = 4096;
export const ACCOUNT_NAME_LIMIT = 40;
export const ACCOUNTS_LIMIT = 30;
/** From this share up, the limit is shown as a warning. */
export const LIMIT_HIGH_PCT = 80;

export function sanitizeAccounts(value: unknown): Account[] {
  const accounts: Account[] = [];
  for (const item of Array.isArray(value) ? (value as Partial<Account>[]) : []) {
    if (!item || typeof item !== 'object') continue;
    if (typeof item.id !== 'string' || !/^[\w-]{1,64}$/.test(item.id)) continue;
    if (accounts.some((a) => a.id === item.id)) continue;
    if (!AGENT_PROFILE_IDS.includes(item.profile as AgentProfileId)) continue;
    const folder = typeof item.folder === 'string' ? item.folder.trim() : '';
    const name = typeof item.name === 'string' ? item.name.trim().slice(0, ACCOUNT_NAME_LIMIT) : '';
    if (!folder || folder.length > 4096 || !name) continue;
    accounts.push({
      id: item.id,
      profile: item.profile as AgentProfileId,
      name,
      folder,
      command: sanitizeAgentCommand(item.command) ?? '',
      reserve: item.reserve === true,
      hidden: item.hidden === true,
    });
    if (accounts.length === ACCOUNTS_LIMIT) break;
  }
  return accounts;
}

/** Two letters that tell one account of a provider from another: "Ana Lima" is AL. */
export function accountInitials(name: string): string {
  const words = name.split(/[\s._@-]+/).filter(Boolean);
  // "Claude work" is told apart by "work".
  const own = words.length > 1 ? words.filter((w) => !/^(claude|codex)$/i.test(w)) : words;
  const letters =
    own.length > 1 ? own.slice(0, 2).map((w) => [...w][0]) : [...(own[0] ?? '')].slice(0, 2);
  return letters.join('').toUpperCase();
}

export const sanitizeSwitchMode = (value: unknown): AccountSwitchMode =>
  value === 'off' || value === 'auto' ? value : 'ask';

/** How much of a limit is spent now: one that started over since it was read is at zero. */
export function usedNow(window: LimitWindow | null, now: number): number | null {
  if (!window) return null;
  if (window.resetsAt !== null && window.resetsAt <= now) return 0;
  return Math.min(100, Math.max(0, window.usedPct));
}

/** The limit closest to its end is the one that stops the account. */
export function spentPct(limits: AccountLimits | null, now: number): number | null {
  const shares = [usedNow(limits?.session ?? null, now), usedNow(limits?.weekly ?? null, now)];
  const known = shares.filter((n): n is number => n !== null);
  return known.length ? Math.max(...known) : null;
}

/**
 * Who goes on with the work of an account that ran out: another one of the same provider, logged
 * in, with something left; the least spent first. One whose use is unknown comes after those with
 * plenty left, and before those about to end.
 */
export function nextAccount(
  accounts: readonly AccountView[],
  from: AccountView,
  now: number,
  onlyReserve = false,
): AccountView | null {
  const score = (a: AccountView) => spentPct(a.limits, now) ?? 50;
  return (
    accounts
      .filter(
        (a) =>
          a.id !== from.id &&
          a.profile === from.profile &&
          a.signedIn &&
          !a.hidden &&
          (!onlyReserve || a.reserve) &&
          score(a) < 100,
      )
      .sort((a, b) => score(a) - score(b))[0] ?? null
  );
}
