// The channels of the accounts of each provider (ADR 0037).
import { ACCOUNT_NAME_LIMIT } from '@shared/accounts';
import { UserError } from '@shared/i18n';
import { AGENT_PROFILE_IDS } from '@shared/session';
import { str } from './args';
import type { IpcKit } from './kit';

export function registerAccountsIpc({ context, handle, session }: IpcKit): void {
  const { accounts } = context;
  handle('accounts:get', () => accounts.state());
  handle('accounts:detect', async () => {
    await accounts.detect();
    return accounts.state();
  });
  handle('accounts:create', (profile, name) => {
    if (!AGENT_PROFILE_IDS.includes(profile)) throw new UserError('error.unknownProfile');
    return accounts.create(profile, str(name, 'name', ACCOUNT_NAME_LIMIT));
  });
  handle('accounts:switch', (sessionId, accountId) =>
    accounts.switchTo(session(sessionId).id, str(accountId, 'account', 64)),
  );
}
