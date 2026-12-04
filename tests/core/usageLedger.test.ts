import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  claudeHistoryReader,
  claudeToolPart,
  codexHistoryReader,
  codexToolPart,
  findTranscript,
} from '@core/agents/usageHistory';
import { costOf, priceOf } from '@core/usage/prices';
import { dayKey, periodStart, UsageLedger } from '@core/usage/UsageLedger';
import { removeDir, tempDir } from './helpers';

// Shapes copied from files written by Claude Code 2.1.336 and Codex (rollouts of November 2026).
const AT = '2026-12-03T15:00:00.000Z';
const claudeBlock = (
  id: string,
  block: Record<string, unknown>,
  usage: Record<string, unknown> = { input_tokens: 10, output_tokens: 100 },
  model = 'claude-opus-5-5',
  timestamp = AT,
) =>
  JSON.stringify({
    type: 'assistant',
    isSidechain: false,
    timestamp,
    message: { model, id, role: 'assistant', content: [block], usage },
  });
const tool = (name: string) => ({ type: 'tool_use', id: `t_${name}`, name, input: {} });
const text = { type: 'text', text: 'ok' };

const codexContext = (model: string) =>
  JSON.stringify({ timestamp: AT, type: 'turn_context', payload: { model, cwd: '/x' } });
const codexCall = (name: string) =>
  JSON.stringify({
    timestamp: AT,
    type: 'response_item',
    payload: { type: 'custom_tool_call', name, input: '...' },
  });
const codexCount = (total: number, last: Record<string, number>, used = 12) =>
  JSON.stringify({
    timestamp: AT,
    type: 'event_msg',
    payload: {
      type: 'token_count',
      info: {
        total_token_usage: { total_tokens: total },
        last_token_usage: last,
        model_context_window: 258400,
      },
      rate_limits: { primary: { used_percent: used } },
    },
  });

describe('claudeHistoryReader', () => {
  it('counts each answer once, with every tool its blocks called', () => {
    const reader = claudeHistoryReader();
    const usage = {
      input_tokens: 2,
      cache_creation_input_tokens: 300,
      cache_read_input_tokens: 5000,
      output_tokens: 90,
      cache_creation: { ephemeral_1h_input_tokens: 200, ephemeral_5m_input_tokens: 100 },
    };
    reader.line(claudeBlock('msg_1', { type: 'thinking', thinking: '' }, usage));
    reader.line(claudeBlock('msg_1', tool('Read'), usage));
    reader.line(claudeBlock('msg_1', tool('Edit'), usage));
    expect(reader.drain()).toEqual([]);
    expect(reader.pending()?.parts).toEqual(['read', 'edit']);

    reader.line(claudeBlock('msg_2', text));
    const [first] = reader.drain();
    expect(first).toMatchObject({
      model: 'claude-opus-5-5',
      parts: ['read', 'edit'],
      input: 2,
      write5m: 100,
      write1h: 200,
      cacheRead: 5000,
      output: 90,
      at: Date.parse(AT),
    });
    expect(reader.pending()?.parts).toEqual(['text']);

    // A line of an answer already counted, seen again, adds nothing.
    reader.line(claudeBlock('msg_1', tool('Bash'), usage));
    expect(reader.drain()).toEqual([]);
  });

  it('puts the whole file of a subagent under subagent', () => {
    const reader = claudeHistoryReader('subagent');
    reader.line(claudeBlock('msg_a', tool('Grep')));
    expect(reader.pending()?.parts).toEqual(['subagent']);
  });

  it('skips the answers the CLI writes for errors, which cost nothing', () => {
    const reader = claudeHistoryReader();
    reader.line(claudeBlock('msg_x', text, { input_tokens: 0, output_tokens: 0 }, '<synthetic>'));
    expect(reader.pending()).toBeNull();
  });

  it('maps tool names to parts', () => {
    expect(claudeToolPart('Bash')).toBe('shell');
    expect(claudeToolPart('Grep')).toBe('search');
    expect(claudeToolPart('Agent')).toBe('subagent');
    expect(claudeToolPart('mcp__github__get_issue')).toBe('mcp');
    expect(claudeToolPart('Something')).toBe('other');
  });
});

describe('codexHistoryReader', () => {
  it('takes each request from its token_count, with the tools called before it', () => {
    const reader = codexHistoryReader();
    reader.line(codexContext('gpt-6-astra'));
    reader.line(
      codexCount(1000, { input_tokens: 1000, cached_input_tokens: 600, output_tokens: 40 }),
    );
    reader.line(codexCall('exec'));
    reader.line(codexCall('apply_patch'));
    reader.line(
      codexCount(2500, { input_tokens: 1400, cached_input_tokens: 1000, output_tokens: 100 }),
    );
    // The same totals again: a repeat of the event, not a request.
    reader.line(
      codexCount(2500, { input_tokens: 1400, cached_input_tokens: 1000, output_tokens: 100 }),
    );
    const events = reader.drain();
    expect(events).toHaveLength(2);
    expect(events[0]).toMatchObject({
      model: 'gpt-6-astra',
      parts: ['text'],
      input: 400,
      cacheRead: 600,
    });
    expect(events[1]).toMatchObject({
      parts: ['shell', 'edit'],
      input: 400,
      output: 100,
      planUsedPct: 12,
    });
  });

  it('maps tool names to parts', () => {
    expect(codexToolPart('exec')).toBe('shell');
    expect(codexToolPart('apply_patch')).toBe('edit');
    expect(codexToolPart('spawn_agent')).toBe('subagent');
  });
});

describe('prices', () => {
  it('knows the Claude models, dated or with a context suffix, and no others', () => {
    expect(priceOf('claude-opus-5-5')).toEqual({ input: 4, output: 20, cacheRead: 0.2 });
    expect(priceOf('claude-opus-5-5[1m]')?.input).toBe(4);
    expect(priceOf('claude-opus-5')?.input).toBe(5);
    expect(priceOf('claude-opus-4-1-20250805')?.input).toBe(15);
    expect(priceOf('claude-sonnet-4-5-20250929')?.input).toBe(3);
    expect(priceOf('claude-haiku-5-5')?.output).toBe(0.5);
    expect(priceOf('gpt-6-astra')).toBeNull();
  });

  it('prices cache writes by how long they live', () => {
    const cost = costOf('claude-opus-5-5', {
      input: 1_000_000,
      write5m: 1_000_000,
      write1h: 1_000_000,
      cacheRead: 1_000_000,
      output: 1_000_000,
    });
    // 4 + 4×1.25 + 4×2 + 0.2 + 20
    expect(cost).toBeCloseTo(37.2);
    expect(
      costOf('gpt-6-astra', { input: 1, write5m: 0, write1h: 0, cacheRead: 0, output: 1 }),
    ).toBeNull();
  });
});

describe('periodStart', () => {
  it('counts today in the period', () => {
    const now = new Date(2026, 11, 3, 9, 0).getTime();
    expect(periodStart('today', now)).toBe('2026-12-03');
    expect(periodStart('7d', now)).toBe('2026-11-27');
    expect(periodStart('30d', now)).toBe('2026-11-04');
    expect(periodStart('all', now)).toBeNull();
  });
});

describe('UsageLedger', () => {
  let dir: string;
  beforeEach(() => {
    dir = tempDir('ac-ledger-');
  });
  afterEach(() => removeDir(dir));

  const today = new Date(2026, 11, 3, 15, 0).getTime();
  const at = (daysAgo: number) => new Date(today - daysAgo * 86_400_000).toISOString();

  it('adds up sessions, models, parts, days and tasks, and keeps closed sessions', async () => {
    const claude = path.join(dir, 'conversa.jsonl');
    fs.writeFileSync(
      claude,
      [
        claudeBlock(
          'm1',
          tool('Bash'),
          { input_tokens: 1_000_000, output_tokens: 0 },
          'claude-opus-5-5',
          at(0),
        ),
        claudeBlock(
          'm2',
          text,
          { input_tokens: 0, output_tokens: 1_000_000 },
          'claude-sonnet-5-5',
          at(3),
        ),
      ].join('\n') + '\n',
    );
    // A subagent's file, beside the conversation.
    fs.mkdirSync(path.join(dir, 'conversa', 'subagents'), { recursive: true });
    fs.writeFileSync(
      path.join(dir, 'conversa', 'subagents', 'agent-1.jsonl'),
      claudeBlock(
        's1',
        tool('Read'),
        { input_tokens: 0, output_tokens: 1_000_000 },
        'claude-haiku-5-5',
        at(0),
      ) + '\n',
    );
    const codex = path.join(dir, 'rollout.jsonl');
    fs.writeFileSync(
      codex,
      [
        codexContext('gpt-6-astra'),
        codexCount(500, { input_tokens: 500, cached_input_tokens: 0, output_tokens: 0 }),
      ].join('\n') + '\n',
    );

    const ledger = new UsageLedger({ file: path.join(dir, 'usage.json'), now: () => today });
    ledger.sync([
      { id: 'a', name: 'Claude', profile: 'claude-code', group: 'repo', task: 'Corrigir login' },
      { id: 'b', name: 'Codex', profile: 'codex', group: null, task: null },
    ]);
    ledger.addFile('a', claude);
    ledger.addFile('b', codex);
    ledger.closed('b');

    const all = await ledger.report('all');
    // Opus input 1M = $4, Sonnet output 1M = $10, Haiku output 1M = $0.50.
    expect(all.total.costUsd).toBeCloseTo(14.5);
    expect(all.total.unpricedTokens).toBe(500);
    expect(all.sessions.map((s) => [s.id, s.open])).toEqual([
      ['a', true],
      ['b', false],
    ]);
    expect(all.sessions[0]?.models).toEqual([
      'claude-haiku-5-5',
      'claude-opus-5-5',
      'claude-sonnet-5-5',
    ]);
    expect(Object.fromEntries(all.parts.map((p) => [p.part, p.totals.costUsd]))).toEqual({
      text: 10,
      shell: 4,
      subagent: 0.5,
    });
    expect(all.models.find((m) => m.model === 'gpt-6-astra')?.priced).toBe(false);
    expect(all.tasks).toEqual([expect.objectContaining({ title: 'Corrigir login', sessions: 1 })]);
    expect(all.days.map((d) => d.day)).toEqual([dayKey(Date.parse(at(3))), dayKey(today)]);

    const todayOnly = await ledger.report('today');
    expect(todayOnly.total.costUsd).toBeCloseTo(4.5);

    // What is appended later is read from where the last report stopped.
    fs.appendFileSync(
      claude,
      claudeBlock(
        'm3',
        text,
        { input_tokens: 1_000_000, output_tokens: 0 },
        'claude-opus-5-5',
        at(0),
      ) + '\n',
    );
    // m3 is still the answer being written: counted, not yet for good.
    expect((await ledger.report('today')).total.costUsd).toBeCloseTo(8.5);

    // The ledger survives the app: a new one reads the same file.
    ledger.dispose();
    const again = new UsageLedger({ file: path.join(dir, 'usage.json'), now: () => today });
    expect(again.get('b')).toMatchObject({ closedAt: today, files: [codex] });
    expect((await again.report('all')).sessions).toHaveLength(2);

    again.clearClosed();
    expect((await again.report('all')).sessions.map((s) => s.id)).toEqual(['a']);
    again.dispose();
  });

  it('finds the file of a conversation known only by its id', async () => {
    const file = path.join(dir, 'found.jsonl');
    fs.writeFileSync(
      file,
      claudeBlock('m1', text, { input_tokens: 0, output_tokens: 1_000_000 }) + '\n',
    );
    const ledger = new UsageLedger({
      file: path.join(dir, 'usage.json'),
      now: () => today,
      findTranscript: async (profile, id) =>
        profile === 'claude-code' && id === 'conv-1' ? file : null,
    });
    ledger.sync([
      {
        id: 'a',
        name: 'A',
        profile: 'claude-code',
        group: null,
        task: null,
        conversationId: 'conv-1',
      },
    ]);
    expect((await ledger.report('all')).total.costUsd).toBeCloseTo(20);
    ledger.dispose();
  });

  it('starts over a file that was written again from the start', async () => {
    const file = path.join(dir, 'c.jsonl');
    const big = claudeBlock('m1', text, { input_tokens: 0, output_tokens: 1_000_000 });
    fs.writeFileSync(file, `${big}\n${claudeBlock('m2', text)}\n`);
    const ledger = new UsageLedger({ file: path.join(dir, 'usage.json'), now: () => today });
    ledger.sync([{ id: 'a', name: 'A', profile: 'claude-code', group: null, task: null }]);
    ledger.addFile('a', file);
    expect((await ledger.report('all')).total.output).toBe(1_000_100);
    fs.writeFileSync(file, `${claudeBlock('m9', text)}\n`);
    expect((await ledger.report('all')).total.output).toBe(100);
    ledger.dispose();
  });
});

describe('findTranscript', () => {
  let home: string;
  beforeEach(() => {
    home = tempDir('ac-home-');
  });
  afterEach(() => removeDir(home));

  it('looks in ~/.claude and in the folders of other accounts', async () => {
    const other = path.join(home, '.claude-personal', 'projects', 'G--repo');
    fs.mkdirSync(other, { recursive: true });
    const id = '1952d487-7d6a-44f9-8452-5b7cd51b2eff';
    fs.writeFileSync(path.join(other, `${id}.jsonl`), '');
    const saved = process.env.CLAUDE_CONFIG_DIR;
    delete process.env.CLAUDE_CONFIG_DIR;
    try {
      expect(await findTranscript('claude-code', id, home)).toBe(path.join(other, `${id}.jsonl`));
      expect(await findTranscript('claude-code', 'aaaaaaaa-0000', home)).toBeNull();
      expect(await findTranscript('claude-code', '../etc', home)).toBeNull();
    } finally {
      if (saved !== undefined) process.env.CLAUDE_CONFIG_DIR = saved;
    }
  });
});
