// The channels of the requests by voice (ADR 0040). The renderer shows what was understood; here
// it is checked again and done.
import { UserError } from '@shared/i18n';
import { AGENT_PROFILE_IDS } from '@shared/session';
import { startDictation } from '../voice';
import { str } from './args';
import type { IpcKit } from './kit';

const TEXT_LIMIT = 50_000;

export function registerVoiceIpc({ context, manager, handle, session, ...kit }: IpcKit): void {
  const { prompts } = context;
  handle('voice:dictate', () => startDictation(context.testMode));
  handle('voice:send', (id, value) => {
    const { id: sessionId } = session(id);
    const text = str(value, 'text', TEXT_LIMIT);
    if (manager.isRunning(sessionId)) {
      manager.sendText(sessionId, text, { submit: true });
      return;
    }
    manager.start(sessionId);
    prompts.send(sessionId, text);
  });
  handle('voice:start', async (folder, profile, value) => {
    const cwd = str(folder, 'folder');
    if (!AGENT_PROFILE_IDS.includes(profile)) throw new UserError('error.unknownProfile');
    if (!(await kit.isFolder(cwd))) throw new UserError('error.control.noFolder', { folder: cwd });
    const name = cwd.split(/[\\/]/).filter(Boolean).pop() ?? cwd;
    const created = manager.create({ name, cwd, profile });
    kit.remember(created.cwd);
    manager.start(created.id);
    if (value) prompts.send(created.id, str(value, 'text', TEXT_LIMIT));
    return created.id;
  });
}
