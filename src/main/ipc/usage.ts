// The channels of the spend screen: what each session spent, read from the agents' files.
import type { IpcKit } from './kit';
import { usagePeriod } from './args';

export function registerUsageIpc(kit: IpcKit): void {
  const { context, handle } = kit;
  handle('usage:report', (period) => context.usage.report(usagePeriod(period)));
  handle('usage:clearClosed', () => context.usage.clearClosed());
}
