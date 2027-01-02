import { execFile } from 'node:child_process';
import { EventEmitter } from 'node:events';
import type { SetupState, SetupTool } from '@shared/setup';
import { lastWords, linkTo, plainOutput } from '../accounts/loginOutput';
import { OneProgram } from '../pty/OneProgram';
import type { ToolCommands } from './toolCommands';

const TIMEOUT_MS = 15 * 60_000;
/** The service of Tailscale takes a while to answer right after it is installed. */
const SERVICE_MS = 30_000;
const LOOK_MS = 500;
const LOGIN_HOSTS = ['login.tailscale.com'];

export interface ToolSetupOptions {
  tool: SetupTool;
  commands: ToolCommands;
  /** The folder the processes run in. */
  cwd: string;
  serviceMs?: number;
}

/**
 * Installs a program the app depends on and, for Tailscale, puts this computer in the network of
 * the user (ADR 0042). Only when asked; what is already there is not installed again.
 */
export class ToolSetup extends EventEmitter<{ changed: [state: SetupState | null] }> {
  private readonly program: OneProgram;
  state: SetupState | null = null;
  /** The attempt in course: what belongs to an older one is ignored. */
  private attempt = 0;

  constructor(private readonly options: ToolSetupOptions) {
    super();
    this.program = new OneProgram(options.cwd);
    this.program.on('output', (output) => {
      if (this.state?.step !== 'waiting' || this.state.url) return;
      const url = linkTo(LOGIN_HOSTS, plainOutput(output));
      if (url) this.set({ url });
    });
  }

  async start(): Promise<void> {
    if (this.state?.step === 'installing' || this.state?.step === 'waiting') return;
    const attempt = ++this.attempt;
    this.set({ step: 'installing', url: null, detail: '' });
    try {
      const done = await (this.options.tool === 'git' ? this.git() : this.tailscale(attempt));
      if (attempt !== this.attempt) return;
      if (done) this.set({ step: 'done', url: null });
      else this.fail();
    } catch (err) {
      if (attempt !== this.attempt) return;
      console.error(`Instalação de ${this.options.tool}:`, err);
      this.fail();
    }
  }

  async cancel(): Promise<void> {
    this.attempt++;
    await this.program.end();
    if (this.state) this.set(null);
  }

  private async git(): Promise<boolean> {
    const { commands } = this.options;
    if (!commands.find('git')) await this.install();
    return commands.find('git') !== null;
  }

  private async tailscale(attempt: number): Promise<boolean> {
    const { commands, serviceMs = SERVICE_MS } = this.options;
    const before = await this.backend();
    if (before === 'Running') return true;
    // On Linux it also gives this user the right to log in, so it runs with Tailscale there too.
    if (!commands.find('tailscale') || process.platform === 'linux') await this.install();
    const found = commands.find('tailscale');
    if (attempt !== this.attempt || !found) return false;
    commands.openClient();

    const until = Date.now() + serviceMs;
    let backend = await this.backend();
    while ((!backend || backend === 'NoState' || backend === 'Starting') && Date.now() < until) {
      await new Promise((resolve) => setTimeout(resolve, LOOK_MS));
      backend = await this.backend();
      if (attempt !== this.attempt) return false;
    }
    if (backend === 'Running') return true;
    this.set({ step: 'waiting' });
    // `up` turns on again a computer that is already in the network, as it was configured.
    const [file, ...args] = found;
    const verb = backend === 'Stopped' ? 'up' : 'login';
    return (await this.program.run({ file, args: [...args, verb] }, TIMEOUT_MS)) === 0;
  }

  /** Whether it worked is known by looking for the program: the installers differ in exit codes. */
  private async install(): Promise<void> {
    const command = this.options.commands.install(this.options.tool);
    if (command) await this.program.run(command, TIMEOUT_MS);
  }

  private backend(): Promise<string | null> {
    const found = this.options.commands.find('tailscale');
    if (!found) return Promise.resolve(null);
    const [file, ...args] = found;
    return new Promise((resolve) => {
      execFile(
        file,
        [...args, 'status', '--json'],
        { timeout: 10_000, windowsHide: true, maxBuffer: 16 * 1024 * 1024 },
        (_err, stdout) => {
          try {
            resolve((JSON.parse(stdout) as { BackendState?: string }).BackendState ?? null);
          } catch {
            resolve(null);
          }
        },
      );
    });
  }

  private fail(): void {
    const detail = lastWords(plainOutput(this.program.output));
    this.set({ step: 'failed', url: null, detail });
  }

  private set(patch: Partial<SetupState> | null): void {
    this.state = patch && ({ ...this.state, ...patch } as SetupState);
    this.emit('changed', this.state);
  }
}
