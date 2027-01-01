// The channels of the accounts of each provider (ADRs 0037 and 0041).
import os from 'node:os';
import { app } from 'electron';
import { AccountConnect } from '@core/accounts/AccountConnect';
import { findOnPath } from '@core/agents';
import { ACCOUNT_NAME_LIMIT, CONNECT_CODE_LIMIT, type ConnectRequest } from '@shared/accounts';
import { UserError } from '@shared/i18n';
import { AGENT_PROFILE_IDS } from '@shared/session';
import { str } from './args';
import type { IpcKit } from './kit';

export function registerAccountsIpc({ context, handle, session }: IpcKit): void {
  const { accounts, testMode } = context;
  const standIn = process.env.AGENT_CONTROLLER_TEST_LOGIN;
  const connect = new AccountConnect({
    accounts,
    agents: (refresh) => context.detectAgents(refresh),
    cwd: os.homedir(),
    // No test signs in for real: without a script to stand in, the login just fails.
    ...(testMode && {
      program: [
        findOnPath('node') ?? 'node',
        standIn ?? '-e',
        ...(standIn ? [] : ['process.exit(1)']),
      ],
    }),
  });
  connect.on('changed', (state) => context.send('accounts:connecting', state));
  app.once('will-quit', () => void connect.cancel());

  handle('accounts:get', () => accounts.state());
  handle('accounts:detect', async () => {
    await accounts.detect();
    return accounts.state();
  });
  handle('accounts:connect', (value) => {
    const request = (value ?? {}) as Partial<ConnectRequest>;
    const { profile } = request;
    if (!profile || !AGENT_PROFILE_IDS.includes(profile)) {
      throw new UserError('error.unknownProfile');
    }
    return connect.start({
      profile,
      ...(request.accountId !== undefined && {
        accountId: str(request.accountId, 'account', 64),
      }),
      name: str(request.name ?? '', 'name', ACCOUNT_NAME_LIMIT),
      install: request.install === true,
      device: request.device === true,
    });
  });
  handle('accounts:connectCode', (value) => {
    const code = str(value, 'text', CONNECT_CODE_LIMIT).trim();
    // One line of printable text: it goes to the input of a program.
    if (!/^[\x21-\x7e]+$/.test(code)) {
      throw new UserError('error.invalidArgument', { name: { key: 'arg.text' } });
    }
    connect.answer(code);
  });
  handle('accounts:connectCancel', () => connect.cancel());
  handle('accounts:switch', (sessionId, accountId) =>
    accounts.switchTo(session(sessionId).id, str(accountId, 'account', 64)),
  );
}
