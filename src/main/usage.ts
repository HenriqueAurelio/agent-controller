// What each session spent, closed ones included: the ledger follows the list of sessions and the
// conversation files their agents name in each hook.
import path from 'node:path';
import { transcriptOfHook } from '@core/agents/usageHistory';
import type { SessionManager } from '@core/sessions/SessionManager';
import type { HookServer } from '@core/signals/HookServer';
import type { TaskBoard } from '@core/tasks/TaskBoard';
import { UsageLedger } from '@core/usage/UsageLedger';

export function startUsage(
  manager: SessionManager,
  hooks: HookServer,
  tasks: TaskBoard,
  userData: string,
): UsageLedger {
  const usage = new UsageLedger({ file: path.join(userData, 'usage.json') });
  const sync = () => {
    const groupNames = new Map(manager.listGroups().map((g) => [g.id, g.name]));
    usage.sync(
      manager.list().map((s) => ({
        id: s.id,
        name: s.name,
        profile: s.profile,
        group: (s.groupId && groupNames.get(s.groupId)) || null,
        task: tasks.findBySession(s.id)?.title ?? null,
        conversationId: s.conversationId,
      })),
    );
  };
  sync();
  manager.on('sessions', sync);
  hooks.on('message', (message) => {
    const file = transcriptOfHook(message);
    if (file) usage.addFile(message.sessionId, file);
  });
  manager.on('removed', (id) => usage.closed(id));
  return usage;
}
