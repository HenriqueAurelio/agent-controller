// The channels that install what the app depends on (ADR 0042): Tailscale and git.
import os from 'node:os';
import { app, shell } from 'electron';
import { findOnPath } from '@core/agents';
import { systemTools, type ToolCommands } from '@core/setup/toolCommands';
import { ToolSetup } from '@core/setup/ToolSetup';
import { UserError } from '@shared/i18n';
import { SETUP_TOOLS, type SetupStates, type SetupTool } from '@shared/setup';
import type { IpcKit } from './kit';

/** The address in the network shows up a little after the login: the server is told to look. */
const LOOK_AGAIN_MS = [0, 2_000, 5_000, 10_000];

/** No test installs anything or signs in for real: a script stands in, or nothing is found. */
function testTools(): ToolCommands {
  const script = process.env.AGENT_CONTROLLER_TEST_SETUP;
  const node = findOnPath('node') ?? 'node';
  return {
    find: () => (script ? [node, script] : null),
    install: () => null,
    openClient: () => {},
  };
}

export function registerSetupIpc({ context, handle, manager }: IpcKit): void {
  const { testMode, remote, send } = context;
  const commands = testMode ? testTools() : systemTools();
  const setups = {} as Record<SetupTool, ToolSetup>;
  for (const tool of SETUP_TOOLS) {
    const setup = new ToolSetup({ tool, commands, cwd: os.homedir() });
    setups[tool] = setup;
    let opened: string | null = null;
    setup.on('changed', (state) => {
      send('setup:changed', tool, state);
      // Tailscale only writes the link: the page is opened for it, once.
      if (state?.url && state.url !== opened && !testMode) void shell.openExternal(state.url);
      opened = state?.url ?? null;
      if (state?.step !== 'done') return;
      if (tool === 'tailscale') {
        for (const ms of LOOK_AGAIN_MS) setTimeout(() => remote.configure(), ms).unref();
      } else {
        for (const session of manager.list()) send('git:changed', session.id);
      }
    });
    app.once('will-quit', () => void setup.cancel());
  }
  const setupOf = (tool: unknown): ToolSetup => {
    if (!SETUP_TOOLS.includes(tool as SetupTool)) {
      throw new UserError('error.invalidArgument', { name: { key: 'arg.name' } });
    }
    return setups[tool as SetupTool];
  };

  handle('setup:get', () => {
    const states: SetupStates = {};
    for (const tool of SETUP_TOOLS) {
      const { state } = setups[tool];
      if (state) states[tool] = state;
    }
    return states;
  });
  handle('setup:start', (tool) => setupOf(tool).start());
  handle('setup:cancel', (tool) => setupOf(tool).cancel());
}
