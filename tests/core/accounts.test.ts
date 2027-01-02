import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountService, type AccountSessions } from '@core/accounts/AccountService';
import { accountEnv, findAccounts, loginOf, mergeAccounts } from '@core/accounts/folders';
import { copyConversation } from '@core/accounts/moveConversation';
import { claudeUsageReader, codexUsageReader } from '@core/agents/usage';
import { createSocketPath, HookServer, type HookMessage } from '@core/signals/HookServer';
import {
  accountInitials,
  nextAccount,
  sanitizeAccounts,
  spentPct,
  usedNow,
  type Account,
  type AccountSwitchMode,
  type AccountView,
} from '@shared/accounts';
import type { Session, SessionUsage } from '@shared/session';
import { AGENTCTL_SCRIPT, removeDir, tempDir, waitFor } from './helpers';

const HOUR = 3_600_000;
const NOW = Date.parse('2027-01-01T12:00:00Z');
const ID = '0f9d7c3e-1111-4222-8333-444455556666';

let home: string;
beforeEach(() => (home = tempDir()));
afterEach(() => removeDir(home));

const write = (file: string, text = '{}') => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};
const signIn = (folder: string) => write(path.join(home, folder, '.credentials.json'));

/** What Claude Code 2.1 writes when the plan refuses a request (copied from a real one). */
const refusal = (at: number, resetsAt: number) =>
  JSON.stringify({
    type: 'assistant',
    timestamp: new Date(at).toISOString(),
    message: { model: '<synthetic>', id: 'x', usage: { input_tokens: 0, output_tokens: 0 } },
    quotaLimits: { status: 'rejected', resetsAt: resetsAt / 1000, rateLimitType: 'five_hour' },
    error: 'rate_limit',
    isApiErrorMessage: true,
  });
const answer = (id: string) =>
  JSON.stringify({
    type: 'assistant',
    message: { model: 'claude-opus-5-6', id, usage: { input_tokens: 5, output_tokens: 5 } },
  });

describe('the accounts found on the computer', () => {
  it('are the folders with a login, named after them', () => {
    signIn('.claude');
    signIn('.claude-work');
    write(path.join(home, '.codex', 'auth.json'));
    fs.mkdirSync(path.join(home, '.claude-sem-login'));
    expect(findAccounts(home, {}).map((a) => [a.profile, a.name])).toEqual([
      ['claude-code', 'Claude'],
      ['claude-code', 'Claude work'],
      ['codex', 'Codex'],
    ]);
  });

  it('include the one the environment points at, once', () => {
    signIn('.claude');
    write(path.join(home, 'outra', '.credentials.json'));
    const env = { CLAUDE_CONFIG_DIR: path.join(home, 'outra') };
    expect(findAccounts(home, env).map((a) => a.name)).toEqual(['Claude', 'Claude outra']);
    expect(findAccounts(home, { CLAUDE_CONFIG_DIR: path.join(home, '.claude') })).toHaveLength(1);
  });

  it('keep the name and the choices of the user when found again', () => {
    signIn('.claude');
    const [found] = findAccounts(home, {});
    const known = [{ ...found!, name: 'Pessoal', hidden: true }];
    expect(mergeAccounts(known, findAccounts(home, {}))).toEqual(known);
  });

  it('give the agent its folder, except the default one', () => {
    signIn('.claude');
    signIn('.claude-work');
    const [main, work] = findAccounts(home, {});
    expect(accountEnv(main!, home, {})).toEqual({});
    expect(accountEnv(work!, home, {})).toEqual({ CLAUDE_CONFIG_DIR: work!.folder });
    // The environment already points elsewhere: the default has to be said.
    expect(accountEnv(main!, home, { CLAUDE_CONFIG_DIR: work!.folder })).toEqual({
      CLAUDE_CONFIG_DIR: main!.folder,
    });
  });

  it('show the e-mail of the settings, never the login', () => {
    signIn('.claude');
    write(
      path.join(home, '.claude.json'),
      JSON.stringify({ oauthAccount: { emailAddress: 'a@b.c' } }),
    );
    const read = vi.spyOn(fs, 'readFileSync');
    expect(loginOf(findAccounts(home, {})[0]!, home)).toBe('a@b.c');
    expect(read.mock.calls.some(([file]) => String(file).includes('credentials'))).toBe(false);
    read.mockRestore();
  });

  it('are cleaned when read from the disk', () => {
    const good = { id: 'a', profile: 'codex', name: ' Um ', folder: '/x' };
    expect(sanitizeAccounts([good, good, { ...good, id: 'b', profile: 'z' }, null, 3])).toEqual([
      { ...good, name: 'Um', command: '', reserve: false, hidden: false },
    ]);
  });
});

describe('how much is left', () => {
  const view = (id: string, usedPct: number | null, extra: Partial<AccountView> = {}) =>
    ({
      id,
      profile: 'claude-code',
      name: id,
      folder: id,
      command: '',
      reserve: false,
      hidden: false,
      login: null,
      signedIn: true,
      limits:
        usedPct === null
          ? null
          : { session: { usedPct, resetsAt: NOW + HOUR }, weekly: null, at: NOW },
      ...extra,
    }) as AccountView;

  it('is the limit closest to its end, and zero once it starts over', () => {
    const limits = {
      session: { usedPct: 90, resetsAt: NOW + HOUR },
      weekly: { usedPct: 40, resetsAt: NOW + 50 * HOUR },
      at: NOW,
    };
    expect(spentPct(limits, NOW)).toBe(90);
    expect(usedNow(limits.session, NOW + 2 * HOUR)).toBe(0);
    expect(spentPct(limits, NOW + 2 * HOUR)).toBe(40);
    expect(spentPct(null, NOW)).toBeNull();
  });

  it('chooses who goes on: same provider, logged in, the least spent', () => {
    const from = view('a', 100);
    const pick = (list: AccountView[], reserve = false) =>
      nextAccount([from, ...list], from, NOW, reserve)?.id ?? null;
    expect(pick([view('b', 70), view('c', 20)])).toBe('c');
    expect(pick([view('b', 70), view('c', null)])).toBe('c');
    expect(pick([view('b', 20), view('c', null)])).toBe('b');
    expect(pick([view('b', 100)])).toBeNull();
    expect(pick([view('b', 1, { profile: 'codex' })])).toBeNull();
    expect(pick([view('b', 1, { signedIn: false }), view('c', 1, { hidden: true })])).toBeNull();
    expect(pick([view('b', 1)], true)).toBeNull();
    expect(pick([view('b', 1), view('c', 50, { reserve: true })], true)).toBe('c');
  });
});

describe('what the conversations say of the limits', () => {
  it('Claude: a refusal stands until the next answer', () => {
    const reader = claudeUsageReader();
    reader.line(refusal(NOW, NOW + HOUR));
    expect(reader.snapshot()?.limitHit).toEqual({ at: NOW, resetsAt: NOW + HOUR });
    reader.line(answer('m1'));
    expect(reader.snapshot()?.limitHit).toBeUndefined();
  });

  it('Codex: tells the two windows apart by their length', () => {
    const reader = codexUsageReader();
    const line = (used: number) =>
      JSON.stringify({
        timestamp: new Date(NOW).toISOString(),
        payload: {
          type: 'token_count',
          info: { total_token_usage: { input_tokens: 1 }, last_token_usage: {} },
          rate_limits: {
            primary: { used_percent: used, window_minutes: 10080, resets_at: (NOW + HOUR) / 1000 },
            secondary: { used_percent: 7, window_minutes: 300 },
          },
        },
      });
    reader.line(line(5));
    expect(reader.snapshot()).toMatchObject({
      limits: {
        weekly: { usedPct: 5, resetsAt: NOW + HOUR },
        session: { usedPct: 7, resetsAt: null },
        at: NOW,
      },
    });
    expect(reader.snapshot()?.limitHit).toBeUndefined();
    reader.line(line(100));
    expect(reader.snapshot()?.limitHit).toEqual({ at: NOW, resetsAt: NOW + HOUR });
  });
});

describe('AccountService', () => {
  let accounts: Account[];
  let mode: AccountSwitchMode;
  let session: Session;
  let running: boolean;
  let log: string[];
  let clock: number;
  let service: AccountService;
  const errors: unknown[] = [];

  const build = () => {
    const sessions: AccountSessions = {
      get: (id) => (id === session.id ? session : undefined),
      isRunning: () => running,
      setAccount: (_id, accountId) => {
        session = { ...session, accountId };
        log.push('account');
      },
      stop: async () => {
        running = false;
        log.push('stop');
      },
      start: () => {
        running = true;
        log.push('start');
        service.started(session.id);
      },
      sendWhenReady: (_id, text) => void log.push(`send:${text}`),
    };
    return new AccountService({
      home,
      env: {},
      file: path.join(home, 'limits.json'),
      sessions,
      load: () => accounts,
      save: (list) => (accounts = list),
      mode: () => mode,
      continueText: () => 'siga',
      onError: (err) => errors.push(err),
      now: () => clock,
    });
  };
  const status = (folder: string, used: number): HookMessage => ({
    sessionId: 's',
    source: 'claude-status',
    payload: {
      transcript_path: path.join(home, folder, 'projects', 'p', `${ID}.jsonl`),
      rate_limits: {
        five_hour: { used_percentage: used, resets_at: (NOW + HOUR) / 1000 },
        seven_day: { used_percentage: 12, resets_at: (NOW + 90 * HOUR) / 1000 },
      },
    },
  });
  const usage = (limitHit?: SessionUsage['limitHit']): SessionUsage => ({
    inputTokens: 0,
    cacheReadTokens: 0,
    outputTokens: 0,
    contextTokens: 0,
    contextWindow: null,
    model: null,
    planUsedPct: null,
    ...(limitHit && { limitHit }),
  });
  const byName = (name: string) => service.state().accounts.find((a) => a.name === name)!;

  beforeEach(async () => {
    signIn('.claude');
    signIn('.claude-work');
    accounts = [];
    errors.length = 0;
    mode = 'ask';
    clock = NOW;
    running = true;
    log = [];
    session = {
      id: 's',
      name: 'S',
      cwd: home,
      profile: 'claude-code',
      conversationId: ID,
      order: 0,
    };
    service = build();
    await service.detect();
    session.accountId = byName('Claude').id;
    write(path.join(home, '.claude', 'projects', 'p', `${ID}.jsonl`), 'conversa\n');
    service.started('s');
  });

  it('learns the limits from the status line, and keeps them for the next run', () => {
    service.onHook(status('.claude', 42));
    expect(byName('Claude').limits?.session).toEqual({ usedPct: 42, resetsAt: NOW + HOUR });
    expect(byName('Claude').limits?.weekly?.usedPct).toBe(12);
    service = build();
    expect(byName('Claude').limits?.session?.usedPct).toBe(42);
  });

  it('believes the conversation file over the choice: an alias may use another account', () => {
    service.onHook(status('.claude-work', 9));
    expect(session.accountId).toBe(byName('Claude work').id);
    expect(byName('Claude work').limits?.session?.usedPct).toBe(9);
    expect(byName('Claude').limits).toBeNull();
  });

  it('reads the last limits of Codex with no session open', async () => {
    const day = path.join(home, '.codex', 'sessions', '2027', '01', '01');
    write(path.join(home, '.codex', 'auth.json'));
    write(
      path.join(day, 'rollout-2027-01-01T10-00-00-a.jsonl'),
      `${JSON.stringify({
        timestamp: new Date(NOW).toISOString(),
        payload: { rate_limits: { primary: { used_percent: 33, window_minutes: 10080 } } },
      })}\n`,
    );
    await service.detect();
    expect(byName('Codex').limits?.weekly?.usedPct).toBe(33);
  });

  it('asks: says the session stopped and offers the other account', async () => {
    const told = vi.fn();
    service.on('exhausted', told);
    service.onUsage('s', usage({ at: NOW + 1, resetsAt: NOW + HOUR }));
    const info = {
      accountId: byName('Claude').id,
      resetsAt: NOW + HOUR,
      suggestion: byName('Claude work').id,
    };
    expect(service.state().exhausted).toEqual({ s: info });
    expect(told).toHaveBeenCalledExactlyOnceWith('s', info, false);
    expect(byName('Claude').limits?.session?.usedPct).toBe(100);
    expect(log).toEqual([]);

    await service.switchTo('s', info.suggestion);
    expect(log).toEqual(['stop', 'account', 'start', 'send:siga']);
    expect(
      fs.readFileSync(path.join(home, '.claude-work', 'projects', 'p', `${ID}.jsonl`), 'utf8'),
    ).toBe('conversa\n');
    expect(service.state().exhausted).toEqual({});
  });

  it('a refusal from before the start is not news: the resumed conversation still has it', () => {
    service.onUsage('s', usage({ at: NOW - 1, resetsAt: NOW + HOUR }));
    expect(service.state().exhausted).toEqual({});
  });

  it('forgets it once the agent answers again', () => {
    service.onUsage('s', usage({ at: NOW + 1, resetsAt: NOW + HOUR }));
    service.onUsage('s', usage());
    expect(service.state().exhausted).toEqual({});
  });

  it('automatic: only goes to an account marked for it', async () => {
    mode = 'auto';
    service.onUsage('s', usage({ at: NOW + 1, resetsAt: NOW + HOUR }));
    expect(log).toEqual([]);
    expect(service.state().exhausted.s?.suggestion).toBe(byName('Claude work').id);

    service.started('s');
    accounts = accounts.map((a) => (a.name === 'Claude work' ? { ...a, reserve: true } : a));
    service.onUsage('s', usage({ at: NOW + 2, resetsAt: NOW + HOUR }));
    await waitFor(() => log.includes('send:siga'));
    expect(log).toEqual(['stop', 'account', 'start', 'send:siga']);
    expect(errors).toEqual([]);
  });

  it('off: only says it', () => {
    mode = 'off';
    service.onUsage('s', usage({ at: NOW + 1, resetsAt: NOW + HOUR }));
    expect(service.state().exhausted.s?.suggestion).toBeNull();
  });

  it('a change by choice does not send anything, and a stopped session stays stopped', async () => {
    running = false;
    await service.switchTo('s', byName('Claude work').id);
    expect(log).toEqual(['account']);
  });

  it('refuses an account of another agent', async () => {
    write(path.join(home, '.codex', 'auth.json'));
    await service.detect();
    await expect(service.switchTo('s', byName('Codex').id)).rejects.toThrow();
    expect(log).toEqual([]);
  });

  it('creates a folder for a new account, not logged in yet', () => {
    const { account: made } = service.prepare('claude-code', 'Cliente Ação');
    expect(made.folder).toBe(path.join(home, '.claude-cliente-acao'));
    expect(fs.existsSync(made.folder)).toBe(true);
    expect(byName('Cliente Ação').signedIn).toBe(false);
    // Without a login it may be tried again; with one, the name is taken.
    expect(service.prepare('claude-code', 'cliente acao').created).toBe(false);
    write(path.join(made.folder, '.credentials.json'));
    expect(() => service.prepare('claude-code', 'cliente acao')).toThrow();
    expect(() => service.prepare('claude-code', '///')).toThrow();
  });
});

describe('copyConversation', () => {
  it('takes what is kept beside it, and the latest copy wins', async () => {
    const from = path.join(home, 'a');
    const to = path.join(home, 'b');
    write(path.join(from, 'projects', 'p', `${ID}.jsonl`), 'nova');
    write(path.join(from, 'projects', 'p', ID, 'subagents', 'x.jsonl'), 'sub');
    write(path.join(to, 'projects', 'p', `${ID}.jsonl`), 'velha');
    expect(await copyConversation('claude-code', ID, from, to)).toBe(true);
    expect(fs.readFileSync(path.join(to, 'projects', 'p', `${ID}.jsonl`), 'utf8')).toBe('nova');
    expect(fs.existsSync(path.join(to, 'projects', 'p', ID, 'subagents', 'x.jsonl'))).toBe(true);
    expect(await copyConversation('claude-code', 'nao-existe-esta', from, to)).toBe(false);
  });

  it('Codex: the same day folder', async () => {
    const rest = path.join(
      'sessions',
      '2027',
      '01',
      '01',
      `rollout-2027-01-01T10-00-00-${ID}.jsonl`,
    );
    write(path.join(home, 'a', rest), 'r');
    expect(await copyConversation('codex', ID, path.join(home, 'a'), path.join(home, 'b'))).toBe(
      true,
    );
    expect(fs.existsSync(path.join(home, 'b', rest))).toBe(true);
  });
});

describe('agentctl as the status line', () => {
  const run = (input: string, env: Record<string, string>) =>
    new Promise<string>((resolve) => {
      const child = spawn(process.execPath, [AGENTCTL_SCRIPT, 'claude-status'], {
        env: { ...process.env, AGENTCTL_SESSION_ID: '', AGENTCTL_SOCKET: '', ...env },
      });
      let out = '';
      child.stdout.on('data', (chunk) => (out += chunk));
      child.on('close', () => resolve(out));
      child.stdin.end(input);
    });
  const input = JSON.stringify({ cwd: 'x', rate_limits: { five_hour: { used_percentage: 3 } } });

  it('hands the input to the app and to the status line of the user', async () => {
    const messages: HookMessage[] = [];
    const server = new HookServer({ socketPath: createSocketPath(), isKnownSession: () => true });
    server.on('message', (m) => messages.push(m));
    await server.listen();
    const script = path.join(home, 'linha do usuario.js');
    write(
      script,
      "process.stdin.on('data', (d) => console.log('USO ' + JSON.parse(d).rate_limits.five_hour.used_percentage));",
    );
    const command = `"${process.execPath.replaceAll('\\', '/')}" "${script.replaceAll('\\', '/')}"`;
    write(path.join(home, 'settings.json'), JSON.stringify({ statusLine: { command } }));
    try {
      const out = await run(input, {
        AGENTCTL_SESSION_ID: 's',
        AGENTCTL_SOCKET: server.socketPath,
        CLAUDE_CONFIG_DIR: home,
      });
      expect(out.trim()).toBe('USO 3');
      await waitFor(() => messages.length === 1);
      expect(messages[0]).toMatchObject({ source: 'claude-status', payload: JSON.parse(input) });
    } finally {
      await server.close();
    }
  });

  it('prints nothing without one, and does not need the app', async () => {
    expect(await run(input, { CLAUDE_CONFIG_DIR: home })).toBe('');
  });
});

describe('accountInitials', () => {
  it('tells the accounts of a provider apart, leaving out its name', () => {
    expect(accountInitials('Ana Lima')).toBe('AL');
    expect(accountInitials('ana.souza')).toBe('AS');
    expect(accountInitials('Claude work')).toBe('WO');
    expect(accountInitials('Claude')).toBe('CL');
  });
});
