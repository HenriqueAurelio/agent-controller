// What a session runs: its agent, with the account, the command and the signals it was given.
import {
  buildLaunchCommand,
  findOnPath,
  getProfile,
  wrapInShell,
  type LaunchCommand,
  type LaunchConversation,
} from '@core/agents';
import type { AccountService } from '@core/accounts/AccountService';
import type { AgentctlInstall } from '@core/signals/agentctlInstall';
import type { AppData } from '@core/store/appStore';
import { UserError } from '@shared/i18n';
import type { Session } from '@shared/session';
import { TEST_SHELL, testShell } from './testShell';

export interface LauncherOptions {
  data: AppData;
  agentctl: AgentctlInstall;
  userData: string;
  socketPath: string;
  /** Read at each start: the accounts need the sessions, which need this. */
  accounts(): AccountService;
}

export function createLauncher({
  data,
  agentctl,
  userData,
  socketPath,
  accounts,
}: LauncherOptions): (session: Session, conversation?: LaunchConversation) => LaunchCommand {
  const openAgent = (
    session: Session,
    command: string,
    conversation?: LaunchConversation,
  ): LaunchCommand => {
    if (TEST_SHELL) return testShell(session, socketPath, command);
    const profile = getProfile(session.profile);
    const context = { agentctl, dataDirectory: userData, socketPath };
    // The shell of the user is who finds a command of theirs: the agent need not be on the PATH.
    if (command) {
      return wrapInShell(buildLaunchCommand(profile, session, context, conversation), command);
    }
    const executablePath = findOnPath(profile.executable);
    if (!executablePath) {
      throw new UserError('agent.missing', {
        name: profile.displayName,
        command: profile.installCommand,
      });
    }
    return buildLaunchCommand(profile, session, { ...context, executablePath }, conversation);
  };
  return (session, conversation) => {
    // The command of the session, of its account, or the one the preferences give its agent.
    const command =
      session.command ||
      accounts().find(session.accountId)?.command ||
      data.prefs.agentCommands[session.profile];
    const launch = openAgent(session, command, conversation);
    return { ...launch, env: { ...launch.env, ...accounts().envOf(session) } };
  };
}
