// The app's environment made the one of the user's terminal, before any agent or tool starts.
import { app } from 'electron';
import { addInstallFolders, detectAgent, PROFILES } from '@core/agents';
import { applyUserEnv, resolveUserEnv, shouldResolveUserEnv } from '@core/env/userEnv';
import type { AgentAvailability } from '@shared/agents';
import { testAgents } from './testShell';

/** How long after reading it the environment is not read again because an agent is missing. */
const REREAD_MS = 30_000;

/**
 * The user's environment, read once at the start into `process.env`, where every process the app
 * starts takes its environment from: agents, the shell beside them, git, gh, checks.
 */
export class UserEnvironment {
  private readonly enabled: boolean;
  private readAt = 0;
  /** Settles once the environment is in place, whether or not the shell answered. */
  ready: Promise<void>;

  constructor(testMode: boolean) {
    this.enabled = shouldResolveUserEnv({
      platform: process.platform,
      packaged: app.isPackaged,
      stdoutIsTTY: process.stdout.isTTY === true,
      env: process.env,
      testMode,
    });
    this.ready = this.enabled ? this.read() : Promise.resolve();
  }

  /** Reads it again, unless it was just read; whether it did. */
  reread(): boolean {
    if (!this.enabled || Date.now() - this.readAt < REREAD_MS) return false;
    this.ready = this.read();
    return true;
  }

  private async read(): Promise<void> {
    this.readAt = Date.now();
    const found = await resolveUserEnv();
    applyUserEnv(process.env, found.env);
    if (!found.complete) console.warn('Ambiente do shell do usuário não lido:', found.reason);
  }
}

/**
 * Which agents are installed, looked for on the user's PATH. Asked to look again with one missing,
 * the environment is read again first: an agent installed after the app opened is on the PATH of
 * a terminal opened now, not on the app's.
 */
export function agentDetector(
  userEnv: UserEnvironment,
  testMode: boolean,
): (refresh: boolean) => Promise<AgentAvailability[]> {
  let cache: Promise<AgentAvailability[]> | null = null;
  const detectAll = async () => {
    await userEnv.ready;
    addInstallFolders();
    return Promise.all(Object.values(PROFILES).map((profile) => detectAgent(profile)));
  };
  return (refresh) => {
    if (testMode) return Promise.resolve(testAgents());
    if (refresh || !cache) {
      cache = detectAll().then((found) =>
        refresh && found.some((agent) => agent.status === 'missing') && userEnv.reread()
          ? detectAll()
          : found,
      );
    }
    return cache;
  };
}
