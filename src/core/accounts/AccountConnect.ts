import { EventEmitter } from 'node:events';
import type { ConnectRequest, ConnectState } from '@shared/accounts';
import type { AgentAvailability } from '@shared/agents';
import { UserError } from '@shared/i18n';
import type { AgentProfileId } from '@shared/session';
import { wrapInShell } from '../agents';
import { OneProgram } from '../pty/OneProgram';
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
/** An authorization forgotten in a tab does not hold a process forever. */
const TIMEOUT_MS = 15 * 60_000;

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
  private readonly program: OneProgram;
  private state: ConnectState | null = null;
  /** The attempt in course: what belongs to an older one is ignored. */
  private attempt = 0;
  /** The account made for this login, which goes away when nobody signs in. */
  private made: string | null = null;

  constructor(private readonly options: AccountConnectOptions) {
    super();
    this.program = new OneProgram(options.cwd);
    this.program.on('output', () => this.read());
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
        const installed = await this.program.run(
          wrapInShell({ file: '', args: [], env }, agent.installCommand),
          TIMEOUT_MS,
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
    const exitCode = await this.program.run(
      {
        file: file!,
        args: [...before, ...args],
        env: accounts.loginEnv(account, program !== undefined),
      },
      TIMEOUT_MS,
    );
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
    this.program.write(`${clean}\r`);
  }

  /** Gives up, or closes one that ended. */
  async cancel(): Promise<void> {
    this.attempt++;
    await this.program.end();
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

  private text(): string {
    return plainOutput(this.program.output);
  }

  private read(): void {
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
