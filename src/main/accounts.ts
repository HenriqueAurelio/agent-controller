// The accounts of each provider, tied to the sessions, the preferences and the notices. Started by
// startApp (ADR 0037).
import os from 'node:os';
import path from 'node:path';
import { AccountService } from '@core/accounts/AccountService';
import type { FirstPrompts } from '@core/sessions/FirstPrompts';
import type { SessionManager } from '@core/sessions/SessionManager';
import type { HookServer } from '@core/signals/HookServer';
import type { AppData } from '@core/store/appStore';
import { translate, type MessageKey, type MessageParams } from '@shared/i18n';
import type { EventChannel, IpcEvents } from '@shared/ipc';
import { showNotice } from './notifications';

export interface AccountsOptions {
  data: AppData;
  manager: SessionManager;
  prompts: FirstPrompts;
  hooks: HookServer;
  userData: string;
  testMode: boolean;
  send<K extends EventChannel>(channel: K, ...args: Parameters<IpcEvents[K]>): void;
  /** Brings the window up with the session in sight. */
  reveal(sessionId: string): void;
  pushPhone(title: string, body: string): void;
}

export function startAccounts(options: AccountsOptions): AccountService {
  const { data, manager, prompts, hooks, userData, testMode, send } = options;
  const t = (key: MessageKey, params?: MessageParams) =>
    translate(data.prefs.language, key, params);
  const accounts = new AccountService({
    // The tests must not see the accounts of who runs them.
    home: testMode ? path.join(userData, 'home') : os.homedir(),
    env: testMode ? {} : process.env,
    file: path.join(userData, 'account-limits.json'),
    sessions: {
      get: (id) => manager.get(id),
      isRunning: (id) => manager.isRunning(id),
      setAccount: (id, accountId) => manager.setAccount(id, accountId),
      stop: (id) => manager.stop(id),
      start: (id) => manager.start(id),
      sendWhenReady: (id, text) => prompts.send(id, text),
    },
    load: () => data.prefs.accounts,
    save: (list) => {
      data.prefs = { ...data.prefs, accounts: list };
      manager.flushPersist();
      send('prefs:changed', data.prefs);
    },
    mode: () => data.prefs.accountSwitch,
    continueText: () => t('accounts.continueText'),
    onError: (err) => console.error('Contas:', err),
  });
  hooks.on('message', (message) => accounts.onHook(message));
  manager.on('usage', (id, usage) => accounts.onUsage(id, usage));
  manager.on('started', (session) => accounts.started(session.id));
  manager.on('removed', (id) => accounts.removed(id));
  accounts.on('changed', (state) => send('accounts:changed', state));
  accounts.on('exhausted', (sessionId, info, moved) => {
    const nameOf = (id: string | null) => accounts.find(id ?? undefined)?.name ?? '';
    const title = t('accounts.notice.title', { account: nameOf(info.accountId) });
    const session = manager.get(sessionId)?.name ?? '';
    const body = t(
      moved
        ? 'accounts.notice.moved'
        : info.suggestion
          ? 'accounts.notice.offer'
          : 'accounts.notice.stopped',
      { session, account: nameOf(info.suggestion) },
    );
    options.pushPhone(title, body);
    if (!testMode) {
      showNotice(`account:${sessionId}`, { title, body, silent: !data.prefs.notifySound }, () =>
        options.reveal(sessionId),
      );
    }
  });
  void accounts.detect().catch((err) => console.error('Contas:', err));
  return accounts;
}
