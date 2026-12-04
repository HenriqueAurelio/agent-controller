import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { AgentProfileId } from '@shared/session';
import type { UsagePart } from '@shared/usage';
import type { HookMessage } from '../signals/HookServer';
import { asRecord } from './adapter';
import { findCodexRollout } from './usage';

/** One request to the model, as the conversation file recorded it. */
export interface UsageEvent {
  /** Epoch ms. */
  at: number;
  model: string;
  /** What the request was spent on; its tokens are split evenly among these. */
  parts: UsagePart[];
  input: number;
  /** Cache writes that live 5 minutes (and Codex's, whose lifetime it does not say). */
  write5m: number;
  write1h: number;
  cacheRead: number;
  output: number;
  planUsedPct: number | null;
}

/**
 * Reads a conversation file line by line into requests. Unlike the reader of the badge, it keeps
 * each request apart: its day, its model and the tools it called.
 */
export interface HistoryReader {
  line(text: string): void;
  /** The requests complete since the last call. */
  drain(): UsageEvent[];
  /** A request whose lines may still be coming; counted, but not yet for good. */
  pending(): UsageEvent | null;
}

const num = (value: unknown): number => (typeof value === 'number' && value >= 0 ? value : 0);

function parse(text: string): Record<string, unknown> | null {
  try {
    return asRecord(JSON.parse(text));
  } catch {
    // A line cut by a write in progress, or not JSON.
    return null;
  }
}

const timeOf = (record: Record<string, unknown>): number => {
  const at = typeof record.timestamp === 'string' ? Date.parse(record.timestamp) : NaN;
  return Number.isFinite(at) ? at : Date.now();
};

const CLAUDE_PARTS: Record<string, UsagePart> = {
  Read: 'read',
  NotebookRead: 'read',
  LS: 'read',
  Glob: 'search',
  Grep: 'search',
  ToolSearch: 'search',
  Edit: 'edit',
  MultiEdit: 'edit',
  Write: 'edit',
  NotebookEdit: 'edit',
  Bash: 'shell',
  BashOutput: 'shell',
  PowerShell: 'shell',
  KillShell: 'shell',
  KillBash: 'shell',
  Monitor: 'shell',
  WebFetch: 'web',
  WebSearch: 'web',
  Task: 'subagent',
  Agent: 'subagent',
  SendMessage: 'subagent',
  TodoWrite: 'plan',
  TaskCreate: 'plan',
  TaskUpdate: 'plan',
  TaskList: 'plan',
  EnterPlanMode: 'plan',
  ExitPlanMode: 'plan',
};

export function claudeToolPart(name: string): UsagePart {
  if (name.startsWith('mcp__')) return 'mcp';
  return CLAUDE_PARTS[name] ?? 'other';
}

const CODEX_PARTS: Record<string, UsagePart> = {
  exec: 'shell',
  exec_command: 'shell',
  shell: 'shell',
  local_shell: 'shell',
  container_exec: 'shell',
  write_stdin: 'shell',
  wait: 'shell',
  apply_patch: 'edit',
  view_image: 'read',
  spawn_agent: 'subagent',
  wait_agent: 'subagent',
  send_message: 'subagent',
  close_agent: 'subagent',
  web_search: 'web',
  update_plan: 'plan',
};

export function codexToolPart(name: string): UsagePart {
  if (name.startsWith('mcp__') || name.includes('__')) return 'mcp';
  return CODEX_PARTS[name] ?? 'other';
}

const uniqueParts = (parts: Iterable<UsagePart>): UsagePart[] => {
  const list = [...new Set(parts)];
  return list.length ? list : ['text'];
};

/**
 * Claude Code: each content block of an answer is a line of its own, all with the same
 * `message.id` and `usage`. The request is complete when a line of another message arrives. A
 * subagent's file (`<conversation>/subagents/*.jsonl`) is read with `wholePart` = `subagent`:
 * all of it is work handed to a subagent, whatever tools it used.
 */
export function claudeHistoryReader(wholePart?: UsagePart): HistoryReader {
  const seen = new Set<string>();
  let current: (UsageEvent & { id: string; tools: Set<UsagePart> }) | null = null;
  const done: UsageEvent[] = [];
  const finish = (event: UsageEvent & { id: string; tools: Set<UsagePart> }): UsageEvent => ({
    at: event.at,
    model: event.model,
    parts: wholePart ? [wholePart] : uniqueParts(event.tools),
    input: event.input,
    write5m: event.write5m,
    write1h: event.write1h,
    cacheRead: event.cacheRead,
    output: event.output,
    planUsedPct: null,
  });
  return {
    line(text) {
      if (!text.includes('"assistant"') || !text.includes('usage')) return;
      const record = parse(text);
      if (!record || record.type !== 'assistant') return;
      const message = asRecord(record.message);
      const id = typeof message.id === 'string' ? message.id : null;
      const tools = (Array.isArray(message.content) ? message.content : [])
        .map(asRecord)
        .filter((block) => block.type === 'tool_use' && typeof block.name === 'string')
        .map((block) => claudeToolPart(block.name as string));
      if (current && id && id === current.id) {
        for (const tool of tools) current.tools.add(tool);
        return;
      }
      if (id && seen.has(id)) return;
      const raw = asRecord(message.usage);
      if (!('input_tokens' in raw)) return;
      if (current) done.push(finish(current));
      current = null;
      const creation = asRecord(raw.cache_creation);
      const written = num(raw.cache_creation_input_tokens);
      const write1h = Math.min(written, num(creation.ephemeral_1h_input_tokens));
      const event = {
        id: id ?? '',
        at: timeOf(record),
        model: typeof message.model === 'string' ? message.model : 'unknown',
        tools: new Set(tools),
        parts: [],
        input: num(raw.input_tokens),
        write5m: written - write1h,
        write1h,
        cacheRead: num(raw.cache_read_input_tokens),
        output: num(raw.output_tokens),
        planUsedPct: null,
      };
      // An error the CLI writes as an answer (`<synthetic>`) costs nothing.
      if (!event.input && !event.write5m && !event.write1h && !event.cacheRead && !event.output) {
        return;
      }
      if (id) seen.add(id);
      if (id) current = event;
      else done.push(finish(event));
    },
    drain: () => done.splice(0),
    pending: () => (current ? finish(current) : null),
  };
}

/**
 * Codex: a `token_count` event follows each request, with what that request used
 * (`last_token_usage`). The tool calls written before it are what the request asked for.
 */
export function codexHistoryReader(): HistoryReader {
  let model = 'unknown';
  let lastTotal = -1;
  let tools: UsagePart[] = [];
  const done: UsageEvent[] = [];
  return {
    line(text) {
      if (text.includes('"turn_context"')) {
        const payload = asRecord(parse(text)?.payload);
        if (typeof payload.model === 'string') model = payload.model;
        return;
      }
      if (text.includes('"response_item"')) {
        const payload = asRecord(parse(text)?.payload);
        if (
          (payload.type === 'function_call' || payload.type === 'custom_tool_call') &&
          typeof payload.name === 'string'
        ) {
          tools.push(codexToolPart(payload.name));
        } else if (payload.type === 'local_shell_call') tools.push('shell');
        else if (payload.type === 'web_search_call') tools.push('web');
        return;
      }
      if (!text.includes('token_count')) return;
      const record = parse(text);
      const payload = asRecord(record?.payload);
      if (!record || payload.type !== 'token_count') return;
      const info = asRecord(payload.info);
      const total = num(asRecord(info.total_token_usage).total_tokens);
      const last = asRecord(info.last_token_usage);
      // The same totals again are a repeat of the event (rate limits only), not a request.
      if (!('input_tokens' in last) || total <= lastTotal) return;
      lastTotal = total;
      const cached = num(last.cached_input_tokens);
      const primary = asRecord(asRecord(payload.rate_limits).primary);
      done.push({
        at: timeOf(record),
        model,
        parts: uniqueParts(tools),
        input: Math.max(0, num(last.input_tokens) - cached),
        write5m: num(last.cache_write_input_tokens),
        write1h: 0,
        cacheRead: cached,
        output: num(last.output_tokens),
        planUsedPct: typeof primary.used_percent === 'number' ? primary.used_percent : null,
      });
      tools = [];
    },
    drain: () => done.splice(0),
    pending: () => null,
  };
}

/**
 * The conversation file a hook names, the way the adapters take it: both agents send it as
 * `transcript_path`. Null when the message names none.
 */
export function transcriptOfHook(message: HookMessage): string | null {
  const file = asRecord(message.payload).transcript_path;
  if (typeof file !== 'string' || !path.isAbsolute(file) || !file.endsWith('.jsonl')) return null;
  return file;
}

/** A conversation file and how to read it. */
export interface HistorySource {
  file: string;
  reader: () => HistoryReader;
}

/**
 * The files to read for a conversation file of an agent: the file itself and, for Claude Code,
 * the files of the subagents it started, which are kept beside it.
 */
export async function historySources(
  profile: AgentProfileId,
  file: string,
): Promise<HistorySource[]> {
  if (profile === 'codex') return [{ file, reader: codexHistoryReader }];
  const sources: HistorySource[] = [{ file, reader: () => claudeHistoryReader() }];
  const dir = path.join(file.replace(/\.jsonl$/i, ''), 'subagents');
  const names = await fs.readdir(dir).catch(() => [] as string[]);
  for (const name of names.filter((n) => n.endsWith('.jsonl')).sort()) {
    sources.push({ file: path.join(dir, name), reader: () => claudeHistoryReader('subagent') });
  }
  return sources;
}

/**
 * The folders Claude Code keeps its conversations in: `CLAUDE_CONFIG_DIR`, `~/.claude`, and the
 * `~/.claude-*` folders a second account kept by an alias usually points at.
 */
async function claudeConfigDirs(home: string): Promise<string[]> {
  const dirs = new Set<string>();
  if (process.env.CLAUDE_CONFIG_DIR) dirs.add(process.env.CLAUDE_CONFIG_DIR);
  dirs.add(path.join(home, '.claude'));
  const names = await fs.readdir(home).catch(() => [] as string[]);
  for (const name of names) if (/^\.claude[-_.]/.test(name)) dirs.add(path.join(home, name));
  return [...dirs];
}

/**
 * The conversation file of a conversation the app knows only by id: one opened before the app
 * started keeping the files it reads, or one whose agent never named its file. Null when not found.
 */
export async function findTranscript(
  profile: AgentProfileId,
  conversationId: string,
  home = os.homedir(),
): Promise<string | null> {
  if (!/^[0-9a-z-]{8,64}$/i.test(conversationId)) return null;
  if (profile === 'codex') {
    return findCodexRollout(conversationId, process.env.CODEX_HOME || path.join(home, '.codex'));
  }
  const name = `${conversationId}.jsonl`;
  for (const dir of await claudeConfigDirs(home)) {
    const projects = path.join(dir, 'projects');
    const folders = await fs.readdir(projects).catch(() => [] as string[]);
    for (const folder of folders) {
      const file = path.join(projects, folder, name);
      if (
        await fs
          .stat(file)
          .then((s) => s.isFile())
          .catch(() => false)
      )
        return file;
    }
  }
  return null;
}
