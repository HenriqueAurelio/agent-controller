import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import {
  nextAccount,
  type Account,
  type AccountLimits,
  type AccountsState,
  type AccountSwitchMode,
  type AccountView,
  type ExhaustedSession,
} from '@shared/accounts';
import { UserError } from '@shared/i18n';
import type { AgentProfileId, Session, SessionUsage } from '@shared/session';
import { transcriptOfHook } from '../agents/usageHistory';
import { claudeLimits } from '../agents/limits';
import { CLAUDE_STATUS_SOURCE } from '../agents/commandLine';
import type { HookMessage } from '../signals/HookServer';
import { JsonStore } from '../store/JsonStore';
import {
  accountAt,
  accountEnv,
  ACCOUNT_HOME,
  accountOfFile,
  findAccounts,
  isSignedIn,
  loginOf,
  mergeAccounts,
} from './folders';
import { lastCodexLimits } from './lastCodexLimits';
import { copyConversation } from './moveConversation';

/** What the service needs of the sessions. */
export interface AccountSessions {
  get(id: string): Session | undefined;
  isRunning(id: string): boolean;
  setAccount(id: string, accountId: string): void;
  stop(id: string): Promise<void>;
  start(id: string): void;
  /** Sends a text once the agent, just started, is at its input. */
  sendWhenReady(id: string, text: string): void;
}

export interface AccountServiceOptions {
  home: string;
  /** Where the latest limits are kept between runs of the app. */
  file: string;
  sessions: AccountSessions;
  load(): Account[];
  save(accounts: Account[]): void;
  mode(): AccountSwitchMode;
  /** What is sent to the agent when it goes on in another account. */
  continueText(): string;
  onError(err: unknown): void;
  now?: () => number;
  env?: NodeJS.ProcessEnv;
}

interface Stored {
  version: number;
  limits: Record<string, AccountLimits>;
}

interface AccountEvents {
  changed: [state: AccountsState];
  /** A session stopped because its account ran out; `moved` when another one took over. */
  exhausted: [sessionId: string, info: ExhaustedSession, moved: boolean];
}

/**
 * The accounts of each provider: which there are, how much of each plan is spent, which one a
 * session uses, and the change from one to another with the conversation going along (ADR 0037).
 */
export class AccountService extends EventEmitter<AccountEvents> {
  private readonly limits: Record<string, AccountLimits>;
  private readonly store: JsonStore<Stored>;
  private readonly exhausted = new Map<string, ExhaustedSession>();
  /** When each session last started: a refusal from before it is not news. */
  private readonly startedAt = new Map<string, number>();
  private readonly moving = new Set<string>();
  private readonly now: () => number;

  constructor(private readonly options: AccountServiceOptions) {
    super();
    this.now = options.now ?? Date.now;
    this.store = new JsonStore<Stored>({
      file: options.file,
      version: 1,
      migrations: {},
      defaults: () => ({ version: 1, limits: {} }),
      validate: (raw) => {
        const limits = (raw as Partial<Stored>).limits;
        return { version: 1, limits: limits && typeof limits === 'object' ? limits : {} };
      },
    });
    this.limits = this.store.load().limits;
  }

  /** Looks for accounts on the computer. Called when the app opens and when the user asks. */
  async detect(): Promise<void> {
    const known = this.options.load();
    const merged = mergeAccounts(known, findAccounts(this.options.home, this.options.env));
    if (merged.length !== known.length) this.options.save(merged);
    // Codex writes its limits in the conversations: the last one says it with no session open.
    for (const account of merged) {
      if (account.profile !== 'codex') continue;
      const limits = await lastCodexLimits(account.folder);
      if (limits) this.learn(account.id, limits);
    }
    this.refresh();
  }

  /**
   * The account a login is for. With no name it is the folder the agent uses by itself, which is
   * what a new computer needs; with one, a folder of its own. `created`: it was not there before.
   */
  prepare(profile: AgentProfileId, name: string): { account: Account; created: boolean } {
    const clean = name.trim();
    const slug = clean
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    if (clean && !slug) throw new UserError('error.account.noName');
    const base = path.join(this.options.home, ACCOUNT_HOME[profile].folder);
    const folder = slug ? `${base}-${slug}` : base;
    const account = accountAt(profile, folder, clean);
    const known = this.options.load();
    const same = known.find((a) => a.id === account.id);
    // One that never got its login may be tried again.
    if (same && isSignedIn(same)) throw new UserError('error.account.exists');
    if (same) return { account: same, created: false };
    const created = !fs.existsSync(folder);
    fs.mkdirSync(folder, { recursive: true, mode: 0o700 });
    this.options.save([...known, account]);
    this.refresh();
    return { account, created };
  }

  /** What makes the login of the agent go to the account. `always`: even to the default folder. */
  loginEnv(account: Account, always = false): Record<string, string> {
    if (always) return { [ACCOUNT_HOME[account.profile].variable]: account.folder };
    return accountEnv(account, this.options.home, this.options.env);
  }

  /** Undoes `prepare` for a login given up. One that signed in meanwhile stays. */
  async forget(id: string): Promise<void> {
    const account = this.find(id);
    if (!account || isSignedIn(account)) return;
    this.options.save(this.options.load().filter((a) => a.id !== id));
    this.refresh();
    await fs.promises
      .rm(account.folder, { recursive: true, force: true, maxRetries: 3 })
      .catch(this.options.onError);
  }

  state(): AccountsState {
    return {
      accounts: this.options.load().map((a) => this.view(a)),
      exhausted: Object.fromEntries(this.exhausted),
    };
  }

  private view(account: Account): AccountView {
    return {
      ...account,
      login: loginOf(account, this.options.home),
      signedIn: isSignedIn(account),
      limits: this.limits[account.id] ?? null,
    };
  }

  find(id: string | undefined): Account | undefined {
    return id === undefined ? undefined : this.options.load().find((a) => a.id === id);
  }

  /** What the process of a session gets so that its agent uses the account chosen for it. */
  envOf(session: Session): Record<string, string> {
    const account = this.find(session.accountId);
    if (!account || account.profile !== session.profile) return {};
    return accountEnv(account, this.options.home, this.options.env);
  }

  started(sessionId: string): void {
    this.startedAt.set(sessionId, this.now());
    if (this.exhausted.delete(sessionId)) this.refresh();
  }

  removed(sessionId: string): void {
    this.startedAt.delete(sessionId);
    if (this.exhausted.delete(sessionId)) this.refresh();
  }

  /**
   * Every message of an agent names its conversation file, and so the account really in use: a
   * command of the user's (an alias with its own folder) may have chosen another one.
   */
  onHook(message: HookMessage): void {
    const session = this.options.sessions.get(message.sessionId);
    const file = transcriptOfHook(message);
    const account =
      session && file ? accountOfFile(this.options.load(), session.profile, file) : null;
    if (session && account && account.id !== session.accountId && !this.moving.has(session.id)) {
      this.options.sessions.setAccount(session.id, account.id);
    }
    if (message.source !== CLAUDE_STATUS_SOURCE) return;
    const limits = claudeLimits(message.payload, this.now());
    const owner = account?.id ?? session?.accountId;
    if (limits && owner && this.learn(owner, limits)) this.refresh();
  }

  /** What the conversation file of a session says now. */
  onUsage(sessionId: string, usage: SessionUsage): void {
    const session = this.options.sessions.get(sessionId);
    const account = this.find(session?.accountId);
    if (!session || !account) return;
    let news = false;
    if (usage.limits) news = this.learn(account.id, usage.limits);
    const hit = usage.limitHit;
    const since = this.startedAt.get(sessionId) ?? Number.POSITIVE_INFINITY;
    if (hit && hit.at >= since && (hit.resetsAt === null || hit.resetsAt > this.now())) {
      if (!this.exhausted.has(sessionId) && !this.moving.has(sessionId)) {
        this.ranOut(sessionId, account, hit.resetsAt);
        return;
      }
    } else if (!hit && this.exhausted.delete(sessionId)) news = true;
    if (news) this.refresh();
  }

  private ranOut(sessionId: string, account: Account, resetsAt: number | null): void {
    // The refusal says more than the last share read: the account is out until it starts over.
    const limits = this.limits[account.id];
    const spent = { usedPct: 100, resetsAt };
    this.learn(account.id, {
      session: limits?.session ?? null,
      weekly: limits?.weekly ?? null,
      ...(this.isWeekly(resetsAt) ? { weekly: spent } : { session: spent }),
      at: this.now(),
    });
    const mode = this.options.mode();
    const suggestion = this.nextOf(account, mode === 'auto');
    const info: ExhaustedSession = {
      accountId: account.id,
      resetsAt,
      suggestion: mode === 'off' ? null : ((suggestion ?? this.nextOf(account))?.id ?? null),
    };
    this.exhausted.set(sessionId, info);
    this.refresh();
    const moved = mode === 'auto' && suggestion !== null;
    this.emit('exhausted', sessionId, info, moved);
    if (moved) this.switchTo(sessionId, suggestion.id).catch(this.options.onError);
  }

  /** Only the weekly limit takes more than the short window to start over. */
  private isWeekly(resetsAt: number | null): boolean {
    return resetsAt !== null && resetsAt - this.now() > 5 * 3_600_000;
  }

  private nextOf(account: Account, onlyReserve = false): AccountView | null {
    const accounts = this.options.load().map((a) => this.view(a));
    return nextAccount(accounts, this.view(account), this.now(), onlyReserve);
  }

  /**
   * The session goes on in another account of the same agent, with its conversation. One that had
   * stopped for lack of use is told to continue.
   */
  async switchTo(sessionId: string, accountId: string): Promise<void> {
    const { sessions } = this.options;
    const session = sessions.get(sessionId);
    const target = this.find(accountId);
    if (!session) throw new UserError('error.session.notFound');
    if (!target || target.profile !== session.profile) {
      throw new UserError('error.account.notFound');
    }
    if (session.accountId === accountId || this.moving.has(sessionId)) return;
    this.moving.add(sessionId);
    const wasOut = this.exhausted.has(sessionId);
    const wasRunning = sessions.isRunning(sessionId);
    try {
      if (wasRunning) await sessions.stop(sessionId);
      // With no account on record, the session ran in the agent's own folder.
      const from =
        this.find(session.accountId)?.folder ??
        this.options.env?.[ACCOUNT_HOME[session.profile].variable] ??
        path.join(this.options.home, ACCOUNT_HOME[session.profile].folder);
      const conversation = sessions.get(sessionId)?.conversationId;
      if (conversation) await copyConversation(session.profile, conversation, from, target.folder);
      if (!sessions.get(sessionId)) return; // Closed in the meantime.
      sessions.setAccount(sessionId, accountId);
      this.exhausted.delete(sessionId);
    } finally {
      this.moving.delete(sessionId);
    }
    this.refresh();
    if (!wasRunning) return;
    sessions.start(sessionId);
    if (wasOut) sessions.sendWhenReady(sessionId, this.options.continueText());
  }

  private learn(accountId: string, limits: AccountLimits): boolean {
    const current = this.limits[accountId];
    if (current && current.at > limits.at) return false;
    this.limits[accountId] = limits;
    const same =
      JSON.stringify([current?.session, current?.weekly]) ===
      JSON.stringify([limits.session, limits.weekly]);
    if (!same) {
      try {
        this.store.save({ version: 1, limits: this.limits });
      } catch (err) {
        this.options.onError(err);
      }
    }
    return !same;
  }

  /** Tells the interface how the accounts are now. */
  refresh(): void {
    this.emit('changed', this.state());
  }
}
