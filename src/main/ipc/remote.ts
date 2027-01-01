// The channels of the access by phone (ADR 0039). The settings themselves are preferences.
import { str } from './args';
import type { IpcKit } from './kit';

export function registerRemoteIpc({ context, handle }: IpcKit): void {
  const { remote } = context;
  handle('remote:get', () => remote.state());
  handle('remote:pair', () => remote.pair());
  handle('remote:revoke', (id) => remote.revoke(str(id, 'name', 64)));
  handle('app:quit', () => context.quit());
}
