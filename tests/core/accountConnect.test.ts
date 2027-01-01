import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountConnect } from '../../src/core/accounts/AccountConnect';
import { AccountService } from '../../src/core/accounts/AccountService';
import { deviceCode, lastWords, loginUrl, plainOutput } from '../../src/core/accounts/loginOutput';
import { addInstallFolders } from '../../src/core/agents';
import type { Account, ConnectState } from '../../src/shared/accounts';
import type { AgentAvailability } from '../../src/shared/agents';

const FAKE = path.resolve('tests/fixtures/fake-login.cjs');

describe('what the login prints', () => {
  it('takes the whole link of the provider, and no other', () => {
    const text = plainOutput(
      '\x1b]8;;https://claude.ai/x\x07If not, visit:\x1b[94m\r\nhttps://claude.ai/oauth?a=1&b=2\x1b[m\r\n',
    );
    expect(loginUrl('claude-code', text)).toBe('https://claude.ai/oauth?a=1&b=2');
    // Cut in the middle: the rest is still to come.
    expect(loginUrl('claude-code', 'visit: https://claude.ai/oau')).toBeNull();
    expect(loginUrl('claude-code', 'https://claude.ai.example.com/x \n')).toBeNull();
    expect(loginUrl('codex', 'on http://localhost:1455.\nhttps://auth.openai.com/a?b=1\n')).toBe(
      'https://auth.openai.com/a?b=1',
    );
  });

  it('finds the code to type, and the last words', () => {
    expect(deviceCode(plainOutput('code\r\n\x1b[94m\x1b[3CAB12-CD345\x1b[m\r\n'))).toBe(
      'AB12-CD345',
    );
    expect(deviceCode('https://x.y/AB12-CD345 \n')).toBeNull();
    expect(lastWords('a\n  Login failed: no  \n\n')).toBe('Login failed: no');
  });
});

describe('the folders of the installers', () => {
  it('go at the end of the PATH, once, and only when they exist', () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'ac-inst-'));
    const env: NodeJS.ProcessEnv = { Path: 'primeiro' };
    addInstallFolders(env, home);
    expect(env.Path).toBe('primeiro');
    const bin = path.join(home, '.local', 'bin');
    fs.mkdirSync(bin, { recursive: true });
    addInstallFolders(env, home);
    addInstallFolders(env, home);
    expect(env.Path).toBe(['primeiro', bin].join(path.delimiter));
    fs.rmSync(home, { recursive: true });
  });
});

describe('AccountConnect', () => {
  let home: string;
  let list: Account[];
  let states: (ConnectState | null)[];
  let usable: boolean;
  let installCommand: string;
  let connect: AccountConnect;
  const last = () => states.at(-1);
  const until = (check: () => void) => vi.waitFor(check, { timeout: 20_000, interval: 50 });

  beforeEach(() => {
    home = fs.mkdtempSync(path.join(os.tmpdir(), 'ac-conn-'));
    list = [];
    states = [];
    usable = true;
    installCommand = 'echo nada';
    const accounts = new AccountService({
      home,
      file: path.join(home, 'limits.json'),
      sessions: {} as never,
      load: () => list,
      save: (next) => void (list = next),
      mode: () => 'ask',
      continueText: () => '',
      onError: (err) => {
        throw err;
      },
      env: {},
    });
    connect = new AccountConnect({
      accounts,
      agents: () =>
        Promise.resolve(
          (['claude-code', 'codex'] as const).map(
            (profile) => ({ profile, usable, installCommand }) as AgentAvailability,
          ),
        ),
      cwd: home,
      program: [process.execPath, FAKE],
    });
    connect.on('changed', (state) => states.push(state));
  });
  afterEach(async () => {
    await connect.cancel();
    fs.rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  });

  it('a new computer: the first account is the folder of the agent, in after the code', async () => {
    const ended = connect.start({ profile: 'claude-code' });
    await until(() => expect(last()?.url).toContain('https://claude.ai/oauth/authorize'));
    connect.answer(' certo#1 ');
    await ended;
    expect(last()).toMatchObject({ step: 'done', url: null });
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ name: 'Claude', folder: path.join(home, '.claude') });
    // The name of the one that is there is refused; another one gets a folder of its own.
    await expect(connect.start({ profile: 'claude-code' })).rejects.toThrow();
    expect(last()).toBeNull();
    expect(list).toHaveLength(1);
  });

  it('a refused code says so, and giving up leaves nothing behind', async () => {
    const ended = connect.start({ profile: 'claude-code', name: 'Trabalho' });
    await until(() => expect(last()?.url).toBeTruthy());
    const folder = path.join(home, '.claude-trabalho');
    expect(fs.existsSync(folder)).toBe(true);
    connect.answer('errado');
    await ended;
    expect(last()).toMatchObject({ step: 'failed' });
    expect(last()?.detail).toContain("wasn't accepted");
    await connect.cancel();
    expect(list).toHaveLength(0);
    expect(fs.existsSync(folder)).toBe(false);
  });

  it('a folder that was there before is never removed', async () => {
    const folder = path.join(home, '.codex');
    fs.mkdirSync(folder);
    fs.writeFileSync(path.join(folder, 'config.toml'), 'x = 1');
    const ended = connect.start({ profile: 'codex' });
    await until(() => expect(last()?.url).toContain('auth.openai.com'));
    await connect.cancel();
    await ended;
    expect(fs.existsSync(path.join(folder, 'config.toml'))).toBe(true);
  });

  it('Codex by code: the page and the code to type there', async () => {
    const ended = connect.start({ profile: 'codex', device: true });
    await until(() => expect(states.some((s) => s?.code === 'AB12-CD345')).toBe(true));
    await ended;
    expect(last()).toMatchObject({ step: 'done' });
  });

  it('a missing agent is installed only when asked', async () => {
    usable = false;
    installCommand = 'echo sem-rede';
    await connect.start({ profile: 'codex' });
    expect(last()).toMatchObject({ step: 'missing', detail: 'echo sem-rede' });
    expect(list).toHaveLength(0);
    // What the command installs is there once it runs, however fast that is.
    connect.on('changed', (state) => (usable ||= state?.step === 'installing'));
    await connect.start({ profile: 'codex', install: true, device: true });
    expect(states.some((state) => state?.step === 'installing')).toBe(true);
    expect(last()).toMatchObject({ step: 'done' });
  });
});
