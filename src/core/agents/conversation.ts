import fs from 'node:fs/promises';
import type { ChatMessage, Conversation } from '@shared/remote';
import type { AgentProfileId } from '@shared/session';
import { asRecord } from './adapter';
import { describeRequest } from './permission';

// What was said in a session, from the conversation file its agent writes, for a screen where the
// terminal does not fit. Only the end of the file is read: it may have hundreds of megabytes.

const TAIL_BYTES = 3 * 1024 * 1024;
const MESSAGES = 150;
const TEXT_LIMIT = 20_000;

/** What the agents add to the conversation on their own comes as a tag or under these titles. */
const INJECTED = /^\s*(<[a-zA-Z_-]+[ >]|# AGENTS\.md|Caveat: The messages below)/;

const clean = (text: unknown): string =>
  typeof text === 'string' ? text.trim().slice(0, TEXT_LIMIT) : '';

const timeOf = (record: Record<string, unknown>): number | null => {
  const at = typeof record.timestamp === 'string' ? Date.parse(record.timestamp) : NaN;
  return Number.isFinite(at) ? at : null;
};

const toolText = (name: unknown, input: unknown): string => {
  const { tool, target } = describeRequest(name, input);
  return target ? `${tool}: ${target}` : tool;
};

function claudeMessages(record: Record<string, unknown>): ChatMessage[] {
  if (record.isSidechain === true || record.isMeta === true) return [];
  const at = timeOf(record);
  const content = asRecord(record.message).content;
  const blocks = typeof content === 'string' ? [{ type: 'text', text: content }] : content;
  if (!Array.isArray(blocks)) return [];
  const messages: ChatMessage[] = [];
  for (const item of blocks) {
    const block = asRecord(item);
    if (block.type === 'text') {
      const text = clean(block.text);
      if (!text) continue;
      if (record.type === 'assistant') messages.push({ from: 'agent', text, at });
      else if (!INJECTED.test(text)) messages.push({ from: 'user', text, at });
    } else if (block.type === 'tool_use' && record.type === 'assistant') {
      messages.push({ from: 'tool', text: toolText(block.name, block.input), at });
    }
  }
  return messages;
}

function codexMessages(record: Record<string, unknown>): ChatMessage[] {
  const payload = asRecord(record.payload);
  const at = timeOf(record);
  if (payload.type === 'message') {
    const from = payload.role === 'assistant' ? 'agent' : payload.role === 'user' ? 'user' : null;
    if (!from || !Array.isArray(payload.content)) return [];
    return payload.content.flatMap((item): ChatMessage[] => {
      const text = clean(asRecord(item).text);
      return text && (from === 'agent' || !INJECTED.test(text)) ? [{ from, text, at }] : [];
    });
  }
  if (payload.type === 'function_call') {
    let input: unknown = null;
    try {
      input = JSON.parse(String(payload.arguments));
    } catch {
      // The name alone says enough.
    }
    return [{ from: 'tool', text: toolText(payload.name, input), at }];
  }
  if (payload.type === 'custom_tool_call') {
    const input = typeof payload.input === 'string' ? { command: payload.input } : payload.input;
    return [{ from: 'tool', text: toolText(payload.name, input), at }];
  }
  return [];
}

/** Spares the parsing of the lines with no message: outputs of tools, token counts, states. */
const MAY_HOLD: Record<AgentProfileId, RegExp> = {
  'claude-code': /"type":"(user|assistant)"/,
  codex: /"(message|function_call|custom_tool_call)"/,
};

/** The last messages of a conversation file. */
export async function readConversation(
  profile: AgentProfileId,
  file: string,
  tailBytes = TAIL_BYTES,
): Promise<Conversation> {
  const handle = await fs.open(file, 'r');
  try {
    const { size, mtimeMs } = await handle.stat();
    const start = Math.max(0, size - tailBytes);
    const buffer = Buffer.alloc(size - start);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, start);
    const lines = buffer.subarray(0, bytesRead).toString('utf8').split('\n');
    // Cut at any point, the first line is only the end of one.
    if (start > 0) lines.shift();
    const messages: ChatMessage[] = [];
    for (const line of lines) {
      if (!MAY_HOLD[profile].test(line)) continue;
      let record: Record<string, unknown>;
      try {
        record = asRecord(JSON.parse(line));
      } catch {
        continue; // Still being written.
      }
      messages.push(...(profile === 'codex' ? codexMessages(record) : claudeMessages(record)));
    }
    return {
      messages: messages.slice(-MESSAGES),
      truncated: start > 0 || messages.length > MESSAGES,
      version: `${size}-${Math.round(mtimeMs)}`,
    };
  } finally {
    await handle.close();
  }
}
