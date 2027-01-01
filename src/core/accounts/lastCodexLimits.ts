import fs from 'node:fs/promises';
import path from 'node:path';
import type { AccountLimits } from '@shared/accounts';
import { asRecord } from '../agents/adapter';
import { codexLimits } from '../agents/limits';

/** The end of a conversation is enough: the limits come after every answer. */
const TAIL_BYTES = 256 * 1024;

async function newestIn(dir: string, pattern: RegExp): Promise<string | null> {
  const names = await fs.readdir(dir).catch(() => [] as string[]);
  const name = names
    .filter((n) => pattern.test(n))
    .sort()
    .at(-1);
  return name ? path.join(dir, name) : null;
}

/** The limits in the latest conversation of a Codex home; null when it says none. */
export async function lastCodexLimits(home: string): Promise<AccountLimits | null> {
  let dir: string | null = path.join(home, 'sessions');
  for (let level = 0; level < 3 && dir; level++) dir = await newestIn(dir, /^\d+$/);
  const file = dir && (await newestIn(dir, /^rollout-.*\.jsonl$/));
  if (!file) return null;
  const handle = await fs.open(file, 'r').catch(() => null);
  if (!handle) return null;
  try {
    const { size } = await handle.stat();
    const length = Math.min(size, TAIL_BYTES);
    const buffer = Buffer.alloc(length);
    await handle.read(buffer, 0, length, size - length);
    for (const line of buffer.toString('utf8').split('\n').reverse()) {
      if (!line.includes('"rate_limits"')) continue;
      try {
        const record = asRecord(JSON.parse(line));
        const limits = codexLimits(asRecord(record.payload).rate_limits, record.timestamp);
        if (limits) return limits;
      } catch {
        // The first line of the piece is cut.
      }
    }
    return null;
  } finally {
    await handle.close();
  }
}
