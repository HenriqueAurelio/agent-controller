import { EventEmitter } from 'node:events';
import type { ConnectRequest, ConnectState } from '@shared/accounts';
import type { AgentAvailability } from '@shared/agents';
import { UserError } from '@shared/i18n';
import type { AgentProfileId } from '@shared/session';
import { wrapInShell, type LaunchCommand } from '../agents';
import { PtyManager } from '../pty/PtyManager';
import type { AccountService } from './AccountService';
import { deviceCode, lastWords, loginUrl, plainOutput } from './loginOutput';

/** The login is the agent's own: each one opens the browser and keeps what it gets. */
const LOGIN_ARGS: Record<AgentProfileId, readonly string[]> = {
  'claude-code': ['auth', 'login'],
  codex: ['login'],
};
const DEVICE_ARGS: Partial<Record<AgentProfileId, readonly string[]>> = {
  codex: ['login', '--device-auth'],
};
const PTY_ID = 'connect';
/** An authorization forgotten in a tab does not hold a process forever. */
const TIMEOUT_MS = 15 * 60_000;
/** So that no link is broken in two lines. */
const COLS = 4000;
const OUTPUT_LIMIT = 64_000;

export interface AccountConnectOptions {
  accounts: AccountService;
  agents(refresh: boolean): Promise<AgentAvailability[]>;
  /** The folder the processes run in. */
  cwd: string;
  /** Stands in for the agents in the tests: what runs, before the arguments of the login. */
  program?: readonly string[];
}

/**
 * Connects an account of a provider (ADR 0041): installs the agent when it is missing, runs its
 * own login, and shows what it asks. One at a time. The app never reads what the login keeps.
 */
export class AccountConnect extends EventEmitter<{ changed: [state: ConnectState | null] }> {
  private readonly pty = new PtyManager();
  private state: ConnectState | null = null;
  /** The attempt in course: what belongs to an older one is ignored. */
  private attempt = 0;
  /** The account made for this login, which goes away when nobody signs in. */
  private made: string | null = null;
  private output = '';

  constructor(private readonly options: AccountConnectOptions) {
    super();
    this.pty.on('data', (_id, chunk) => this.read(chunk));
  }

  async start(request: ConnectRequest): Promise<void> {
    await this.cancel();
    const attempt = ++this.attempt;
    const { profile } = request;
    this.set({ profile, accountId: null, step: 'starting', url: null, code: null, detail: '' });
    try {
      let agent = await this.agent(profile, true);
      if (attempt !== this.attempt) return;
      if (!agent.usable) {
        if (!request.install) return this.set({ step: 'missing', detail: agent.installCommand });
        this.set({ step: 'installing' });
        const env = { CODEX_NON_INTERACTIVE: '1' };
        const installed = await this.run(
          wrapInShell({ file: '', args: [], env }, agent.installCommand),
        );
        if (attempt !== this.attempt) return;
        agent = await this.agent(profile, true);
        if (attempt !== this.attempt) return;
        if (!agent.usable) return this.fail(installed === 0 ? '' : lastWords(this.text()));
      }
      await this.login(attempt, request, agent);
    } catch (err) {
      if (attempt !== this.attempt) return;
      await this.dropMade();
      this.attempt++;
      this.set(null);
      throw err;
    }
  }

  private async login(
    attempt: number,
    request: ConnectRequest,
    agent: AgentAvailability,
  ): Promise<void> {
    const { accounts, program } = this.options;
    const { profile } = request;
    const { account, created } = request.accountId
      ? { account: accounts.find(request.accountId), created: false }
      : accounts.prepare(profile, request.name ?? '');
    if (!account || account.profile !== profile) throw new UserError('error.account.notFound');
    this.made = created ? account.id : null;
    this.set({ step: 'waiting', accountId: account.id });
    const args = (request.device && DEVICE_ARGS[profile]) || LOGIN_ARGS[profile];
    const [file, ...before] = program ?? [agent.path ?? agent.executable];
    const exitCode = await this.run({
      file: file!,
      args: [...before, ...args],
      env: accounts.loginEnv(account, program !== undefined),
    });
    if (attempt !== this.attempt) return;
    if (exitCode !== 0) return this.fail(lastWords(this.text()));
    this.made = null;
    await accounts.detect();
    if (attempt === this.attempt) this.set({ step: 'done', url: null, code: null });
  }

  /** What the page of the provider showed for the user to bring back. */
  answer(code: string): void {
    const clean = code.trim();
    if (this.state?.step !== 'waiting' || !clean) return;
    this.pty.write(PTY_ID, `${clean}\r`);
  }

  /** Gives up, or closes one that ended. */
  async cancel(): Promise<void> {
    this.attempt++;
    if (this.pty.has(PTY_ID)) await this.pty.kill(PTY_ID, { graceMs: 0 });
    await this.dropMade();
    if (this.state) this.set(null);
  }

  private async dropMade(): Promise<void> {
    const made = this.made;
    this.made = null;
    if (made) await this.options.accounts.forget(made);
  }

  private async agent(profile: AgentProfileId, refresh: boolean): Promise<AgentAvailability> {
    const found = (await this.options.agents(refresh)).find((a) => a.profile === profile);
    if (!found) throw new UserError('error.unknownProfile');
    return found;
  }

  private run(command: LaunchCommand): Promise<number> {
    this.output = '';
    return new Promise((resolve, reject) => {
      let timer: NodeJS.Timeout | undefined = undefined;
      const onExit = (_id: string, exit: { exitCode: number }) => {
        clearTimeout(timer);
        this.pty.off('exit', onExit);
        resolve(exit.exitCode);
      };
      this.pty.on('exit', onExit);
      try {
        this.pty.create({ id: PTY_ID, ...command, cwd: this.options.cwd, cols: COLS, rows: 40 });
        timer = setTimeout(() => void this.pty.kill(PTY_ID, { graceMs: 0 }), TIMEOUT_MS);
      } catch (err) {
        this.pty.off('exit', onExit);
        reject(err as Error);
      }
    });
  }

  private text(): string {
    return plainOutput(this.output);
  }

  private read(chunk: string): void {
    // The terminal of Windows asks what it talks to, and holds the output back until it knows.
    if (chunk.includes('\x1b[c')) this.pty.write(PTY_ID, '\x1b[?62c');
    this.output = (this.output + chunk).slice(-OUTPUT_LIMIT);
    const state = this.state;
    if (state?.step !== 'waiting') return;
    const text = this.text();
    const url = state.url ?? loginUrl(state.profile, text);
    const code = state.code ?? deviceCode(text);
    if (url !== state.url || code !== state.code) this.set({ url, code });
  }

  private fail(detail: string): void {
    this.set({ step: 'failed', detail, url: null, code: null });
  }

  private set(patch: Partial<ConnectState> | null): void {
    this.state = patch && ({ ...this.state, ...patch } as ConnectState);
    this.emit('changed', this.state);
  }
}
