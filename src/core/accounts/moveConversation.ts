import fs from 'node:fs/promises';
import path from 'node:path';
import type { AgentProfileId } from '@shared/session';
import { findCodexRollout } from '../agents/usage';

const exists = (file: string) =>
  fs.stat(file).then(
    () => true,
    () => false,
  );

async function claudeTranscript(home: string, conversationId: string): Promise<string | null> {
  const projects = path.join(home, 'projects');
  for (const folder of await fs.readdir(projects).catch(() => [] as string[])) {
    const file = path.join(projects, folder, `${conversationId}.jsonl`);
    if (await exists(file)) return file;
  }
  return null;
}

/** The file of a conversation in the folder of an account. */
export const conversationFile = (
  profile: AgentProfileId,
  conversationId: string,
  home: string,
): Promise<string | null> =>
  profile === 'codex'
    ? findCodexRollout(conversationId, home)
    : claudeTranscript(home, conversationId);

/**
 * Puts a conversation where another account of the same agent finds it, to be resumed there. It is
 * a copy: the first account keeps its own. Going back and forth, the latest one wins. False when
 * there is no conversation file to take.
 */
export async function copyConversation(
  profile: AgentProfileId,
  conversationId: string,
  from: string,
  to: string,
): Promise<boolean> {
  const file = await conversationFile(profile, conversationId, from);
  if (!file) return false;
  // The same place under the other home: both agents find a conversation by where it is.
  const target = path.join(to, path.relative(from, file));
  await fs.mkdir(path.dirname(target), { recursive: true });
  // Written aside first: a copy cut in the middle must not replace a good one.
  const partial = `${target}.${process.pid}.tmp`;
  await fs.copyFile(file, partial);
  await fs.rename(partial, target);
  // Claude Code keeps the subagents and the long outputs of a conversation in a folder beside it.
  const beside = file.replace(/\.jsonl$/, '');
  if (await exists(beside)) {
    await fs.cp(beside, target.replace(/\.jsonl$/, ''), { recursive: true, force: true });
  }
  return true;
}
