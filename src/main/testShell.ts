// The plain shells the tests run in place of the agents: no account, no credits, same plumbing.
import { PROFILES, wrapInShell, type LaunchCommand } from '@core/agents';
import type { AgentAvailability } from '@shared/agents';
import type { Session } from '@shared/session';

export const TEST_SHELL = process.env.AGENT_CONTROLLER_TEST_SHELL === '1';

/**
 * In test mode every session runs a plain shell: no account, no credits, same plumbing. A command
 * asked for runs as it would outside the tests, in the shell of the user.
 */
export function testShell(session: Session, socketPath: string, command: string): LaunchCommand {
  const env = { AGENTCTL_SESSION_ID: session.id, AGENTCTL_SOCKET: socketPath };
  if (command) return wrapInShell({ file: '', args: [], env }, command);
  if (process.platform === 'win32') {
    return { file: process.env.ComSpec || 'cmd.exe', args: [], env };
  }
  return { file: 'bash', args: ['--noprofile', '--norc'], env: { ...env, PS1: '$ ' } };
}

/** In test mode the shell beside the agent is the same plain one, for the same reasons. */
export function testAuxShell(): LaunchCommand {
  if (process.platform === 'win32')
    return { file: process.env.ComSpec || 'cmd.exe', args: [], env: {} };
  return { file: 'bash', args: ['--noprofile', '--norc'], env: { PS1: '$ ' } };
}

/** In test mode every agent counts as installed: the shell stands in for it. */
export function testAgents(): AgentAvailability[] {
  return Object.values(PROFILES).map((profile) => ({
    profile: profile.id,
    displayName: profile.displayName,
    executable: profile.executable,
    status: 'ok' as const,
    usable: true,
    minVersion: profile.minVersion,
    lastTestedVersion: profile.lastTestedVersion,
    installCommand: profile.installCommand,
  }));
}
