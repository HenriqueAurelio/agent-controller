// The sessions on the phone (ADR 0039): the server tied to the sessions, the accounts and the
// preferences. Off until the user turns it on. Started by startApp.
import path from 'node:path';
import { app, powerMonitor, powerSaveBlocker } from 'electron';
import type { AccountService } from '@core/accounts/AccountService';
import { conversationFile } from '@core/accounts/moveConversation';
import { findTranscript } from '@core/agents/usageHistory';
import type { ChangesService } from '@core/git/ChangesService';
import { networkAddresses } from '@core/remote/networks';
import { RemoteApi } from '@core/remote/RemoteApi';
import { RemoteDevices } from '@core/remote/RemoteDevices';
import { RemoteServer } from '@core/remote/RemoteServer';
import type { FirstPrompts } from '@core/sessions/FirstPrompts';
import type { SessionManager } from '@core/sessions/SessionManager';
import type { AppData } from '@core/store/appStore';
import { rememberFolder } from '@core/store/recentFolders';
import type { AgentAvailability } from '@shared/agents';
import { errorText } from '@shared/i18n';
import type { EventChannel, IpcEvents } from '@shared/ipc';
import type { PairingCode, RemoteNetwork, RemoteState } from '@shared/remote';
import type { AgentProfileId, Session } from '@shared/session';

/** The network may come and go (a laptop, a VPN): it is looked at again this often. */
const LOOK_EVERY_MS = 30_000;
/** Changes of state come in bursts; a phone needs a few a second at most. */
const PUSH_MS = 400;
const FOLDERS = 30;

export interface RemoteOptions {
  data: AppData;
  manager: SessionManager;
  prompts: FirstPrompts;
  accounts: AccountService;
  changes: ChangesService;
  userData: string;
  /** The name the phone shows for this computer. */
  computer: string;
  detectAgents(refresh: boolean): Promise<AgentAvailability[]>;
  send<K extends EventChannel>(channel: K, ...args: Parameters<IpcEvents[K]>): void;
}

export interface Remote {
  state(): RemoteState;
  pair(): PairingCode | null;
  revoke(deviceId: string): void;
  /** The preferences changed. */
  configure(): void;
  dispose(): Promise<void>;
}

export function startRemote(options: RemoteOptions): Remote {
  const { data, manager, prompts, accounts, changes, userData, send } = options;
  const devices = new RemoteDevices(path.join(userData, 'remote-devices.json'));
  let agents: AgentProfileId[] = [];
  const findAgents = async () => {
    const found = await options.detectAgents(false);
    agents = found
      .filter((a) => a.usable || data.prefs.agentCommands[a.profile])
      .map((a) => a.profile);
  };

  const transcript = async (session: Session): Promise<string | null> => {
    const known = manager.transcriptOf(session.id);
    if (known || !session.conversationId) return known ?? null;
    const account = accounts.find(session.accountId);
    const own =
      account && (await conversationFile(session.profile, session.conversationId, account.folder));
    return own || findTranscript(session.profile, session.conversationId);
  };
  // Apart from the panel of the window, which may be looking at another base of the same session.
  const changesKey = (id: string) => `phone-${id}`;
  manager.on('removed', (id) => void changes.sessionClosed(changesKey(id)));

  const folders = () =>
    [
      ...new Set([
        ...data.prefs.favoriteFolders,
        ...data.recentFolders,
        ...manager.list().flatMap((s) => (s.worktree ? [] : [s.cwd])),
      ]),
    ].slice(0, FOLDERS);

  const api = new RemoteApi({
    sessions: manager,
    prompts,
    accounts,
    transcript,
    changes: async (session) => {
      const key = changesKey(session.id);
      const base = session.worktree?.base ? 'branchBase' : 'head';
      const overview = await changes.overview(key, session.cwd, base, {
        branchBase: session.worktree?.base,
      });
      return overview.ok ? changes.hunks(key, base) : null;
    },
    create: async (input) => {
      const created = manager.create({ ...input, keepSelection: true });
      data.recentFolders = rememberFolder(data.recentFolders, created.cwd);
      return created;
    },
    folders,
    agents: () => agents,
    language: () => data.prefs.language,
    computer: options.computer,
  });
  const server = new RemoteServer({
    devices,
    pageDir: path.join(app.getAppPath(), 'out', 'renderer'),
    page: 'phone.html',
    handle: (request) => api.handle(request),
    state: () => api.state(),
    describeError: (err) => errorText(data.prefs.language, err),
  });

  let listening: { address: string; port: number } | null = null;
  let problem: RemoteState['problem'] = null;
  let applying: Promise<void> = Promise.resolve();
  const tell = () => send('remote:changed', state());
  const state = (): RemoteState => ({
    url: listening
      ? data.prefs.remote.publicUrl || `http://${listening.address}:${listening.port}`
      : null,
    problem,
    networks: Object.keys(networkAddresses()) as RemoteNetwork[],
    devices: devices.list(),
  });

  const apply = async () => {
    const { enabled, network, port } = data.prefs.remote;
    const address = enabled ? networkAddresses()[network] : undefined;
    if (listening && listening.address === address && listening.port === port) return;
    const before = JSON.stringify([listening, problem]);
    if (listening) await server.close();
    listening = null;
    problem = null;
    if (enabled && !address) problem = 'no-network';
    else if (address) {
      try {
        await findAgents();
        await server.listen(address, port);
        listening = { address, port };
      } catch (err) {
        const code = (err as NodeJS.ErrnoException).code;
        problem = code === 'EADDRINUSE' || code === 'EACCES' ? 'port-in-use' : 'failed';
        if (problem === 'failed') console.error('Acesso pelo celular:', err);
      }
    }
    if (!listening) devices.cancelCode();
    if (JSON.stringify([listening, problem]) !== before) tell();
  };
  const configure = () => {
    applying = applying.then(apply);
    stayAwake();
  };

  // A computer that sleeps answers no phone; on battery, the battery comes first.
  let awake: number | null = null;
  const stayAwake = () => {
    const wanted = data.prefs.remote.enabled && !powerMonitor.isOnBatteryPower();
    if (wanted === (awake !== null)) return;
    if (wanted) awake = powerSaveBlocker.start('prevent-app-suspension');
    else if (awake !== null) {
      powerSaveBlocker.stop(awake);
      awake = null;
    }
  };

  let pushing: NodeJS.Timeout | null = null;
  const push = () => {
    if (pushing || server.connected === 0) return;
    pushing = setTimeout(() => {
      pushing = null;
      server.push();
    }, PUSH_MS);
  };
  manager.on('sessions', push);
  accounts.on('changed', push);
  server.on('devices', tell);

  const timer = setInterval(configure, LOOK_EVERY_MS);
  timer.unref();
  configure();

  return {
    state,
    pair: () => {
      const { url } = state();
      if (!url) return null;
      const { code, expiresAt } = devices.createCode();
      // After the `#`, the code is not sent in the address of any request.
      return { url: `${url}/#pair=${code}`, expiresAt };
    },
    revoke: (deviceId) => {
      devices.revoke(deviceId);
      server.drop(deviceId);
      tell();
    },
    configure,
    dispose: async () => {
      clearInterval(timer);
      if (pushing) clearTimeout(pushing);
      await applying;
      await server.close();
    },
  };
}
