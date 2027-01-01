import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readConversation } from '../../src/core/agents/conversation';
import { networkAddresses } from '../../src/core/remote/networks';
import { RemoteApi, type RemoteApiOptions } from '../../src/core/remote/RemoteApi';
import { PAIRING_MS, RemoteDevices } from '../../src/core/remote/RemoteDevices';
import { RemoteServer } from '../../src/core/remote/RemoteServer';
import { sanitizeRemoteSettings } from '../../src/shared/remote';
import type { SessionView } from '../../src/shared/session';

let dir: string;
beforeEach(() => (dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ac-remote-'))));
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('the networks the server may listen on', () => {
  const ip = (address: string, internal = false) =>
    [{ address, internal, family: 'IPv4' }] as never;

  it('tells Tailscale from the local network, and skips virtual adapters', () => {
    expect(
      networkAddresses({
        'vEthernet (WSL)': ip('172.20.0.1'),
        docker0: ip('172.17.0.1'),
        'Wi-Fi': ip('192.168.0.12'),
        Tailscale: ip('100.101.5.6'),
        lo: ip('127.0.0.1', true),
      }),
    ).toEqual({ local: '127.0.0.1', lan: '192.168.0.12', tailscale: '100.101.5.6' });
  });

  it('never offers an address of the internet', () => {
    expect(networkAddresses({ eth0: ip('203.0.113.9'), eth1: ip('100.20.0.1') })).toEqual({
      local: '127.0.0.1',
    });
  });

  it('is off by default, and keeps only valid settings', () => {
    expect(sanitizeRemoteSettings(undefined).enabled).toBe(false);
    expect(
      sanitizeRemoteSettings({
        enabled: 'sim',
        network: '0.0.0.0',
        port: 80,
        publicUrl: 'javascript:alert(1)',
      }),
    ).toEqual({ enabled: false, network: 'tailscale', port: 4517, publicUrl: '' });
    expect(sanitizeRemoteSettings({ publicUrl: 'https://pc.rede.ts.net/x?y' }).publicUrl).toBe(
      'https://pc.rede.ts.net',
    );
  });
});

describe('RemoteDevices', () => {
  it('a code is good for one device and for a few minutes', () => {
    let now = 1000;
    const devices = new RemoteDevices(path.join(dir, 'd.json'), () => now);
    const { code } = devices.createCode();
    const token = devices.pair(code, '  Meu   celular ')!;
    expect(devices.find(token)).toMatchObject({ name: 'Meu celular' });
    expect(devices.pair(code, 'outro')).toBeNull();

    const late = devices.createCode().code;
    now += PAIRING_MS;
    expect(devices.pair(late, 'tarde')).toBeNull();
    expect(devices.list()).toHaveLength(1);
  });

  it('wrong guesses end the code', () => {
    const devices = new RemoteDevices(path.join(dir, 'd.json'));
    const { code } = devices.createCode();
    for (let i = 0; i < 5; i++) expect(devices.pair(`chute${i}`, 'x')).toBeNull();
    expect(devices.pair(code, 'x')).toBeNull();
  });

  it('keeps only the hash of the token, and forgets a revoked device', () => {
    const file = path.join(dir, 'd.json');
    const token = (() => {
      const devices = new RemoteDevices(file);
      return devices.pair(devices.createCode().code, 'x')!;
    })();
    expect(fs.readFileSync(file, 'utf8')).not.toContain(token);
    const again = new RemoteDevices(file);
    const device = again.find(token)!;
    again.revoke(device.id);
    expect(again.find(token)).toBeNull();
    expect(new RemoteDevices(file).find(token)).toBeNull();
  });
});

describe('RemoteServer', () => {
  let server: RemoteServer;
  let devices: RemoteDevices;
  let port: number;
  const handle = vi.fn(async () => ({ ok: true }));

  beforeEach(async () => {
    handle.mockClear();
    fs.mkdirSync(path.join(dir, 'page', 'assets'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'page', 'phone.html'), '<p>celular</p>');
    fs.writeFileSync(path.join(dir, 'page', 'index.html'), 'janela');
    fs.writeFileSync(path.join(dir, 'page', 'assets', 'a-1.js'), 'let a');
    fs.writeFileSync(path.join(dir, 'segredo.json'), '{}');
    devices = new RemoteDevices(path.join(dir, 'd.json'));
    server = new RemoteServer({
      devices,
      pageDir: path.join(dir, 'page'),
      page: 'phone.html',
      handle,
      state: () => ({ sessions: [] }),
      describeError: (err) => (err as Error).message,
    });
    port = await server.listen('127.0.0.1', 0);
  });
  afterEach(() => server.close());

  // Plain node:http: it sends the path and the headers as they are given.
  const ask = (
    method: string,
    url: string,
    headers: Record<string, string> = {},
    body?: string,
  ): Promise<{ status: number; text: string; headers: http.IncomingHttpHeaders }> =>
    new Promise((resolve, reject) => {
      const req = http.request({ host: '127.0.0.1', port, method, path: url, headers }, (res) => {
        let text = '';
        res.on('data', (d) => (text += d));
        res.on('end', () => resolve({ status: res.statusCode!, text, headers: res.headers }));
      });
      req.on('error', reject);
      req.end(body);
    });
  const json = { 'content-type': 'application/json', 'x-aurelium': '1' };
  const pair = async () => {
    const body = JSON.stringify({ code: devices.createCode().code, name: 'Celular' });
    const answer = await ask('POST', '/api/pair', json, body);
    return { answer, cookie: answer.headers['set-cookie']![0]!.split(';')[0]! };
  };

  it('serves the page of the phone and its assets, and no other file', async () => {
    const page = await ask('GET', '/');
    expect(page.text).toContain('celular');
    expect(page.headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect((await ask('GET', '/assets/a-1.js')).text).toBe('let a');
    for (const url of [
      '/index.html',
      '/../segredo.json',
      '/assets/../../segredo.json',
      '/assets/..%2F..%2Fsegredo.json',
      '/assets/..%5C..%5Csegredo.json',
      '/phone.html',
    ]) {
      expect((await ask('GET', url)).status, url).toBe(404);
    }
  });

  it('answers nothing without a paired device', async () => {
    for (const url of ['/api/state', '/api/events', '/api/sessions/x/screen']) {
      expect((await ask('GET', url)).status, url).toBe(401);
    }
    expect((await ask('POST', '/api/sessions', json, '{}')).status).toBe(401);
    expect((await ask('GET', '/api/state', { cookie: 'aurelium=chute' })).status).toBe(401);
    const wrong = await ask('POST', '/api/pair', json, '{"code":"chute"}');
    expect(wrong.status).toBe(403);
    expect(wrong.headers['set-cookie']).toBeUndefined();
    expect(handle).not.toHaveBeenCalled();
  });

  it('pairs with a code, in a cookie no script can read', async () => {
    const { answer, cookie } = await pair();
    expect(answer.headers['set-cookie']![0]).toMatch(/HttpOnly; SameSite=Strict$/);
    expect((await ask('GET', '/api/state', { cookie })).status).toBe(200);
    expect(handle).toHaveBeenCalledOnce();
  });

  it('refuses a change that comes from another site', async () => {
    const { cookie } = await pair();
    const host = `127.0.0.1:${port}`;
    const send = (headers: Record<string, string>) =>
      ask('POST', '/api/sessions/x/text', { cookie, ...headers }, '{"text":"oi"}');
    expect((await send({ 'content-type': 'text/plain' })).status).toBe(403);
    expect((await send({ 'content-type': 'application/json' })).status).toBe(403);
    expect((await send({ ...json, origin: 'https://outro.site' })).status).toBe(403);
    expect(handle).not.toHaveBeenCalled();
    expect((await send({ ...json, origin: `http://${host}` })).status).toBe(200);
  });

  it('refuses a body too large or that is not an object', async () => {
    const { cookie } = await pair();
    const send = (body: string) => ask('POST', '/api/x', { cookie, ...json }, body);
    expect((await send('[1]')).status).toBe(400);
    expect((await send('{')).status).toBe(400);
    const big = await send(JSON.stringify({ a: 'x'.repeat(300_000) })).catch(() => null);
    expect(big === null || big.status === 413).toBe(true);
    expect(handle).not.toHaveBeenCalled();
  });

  it('streams the state, and a revoked device loses it at once', async () => {
    const { cookie } = await pair();
    let text = '';
    const ended = new Promise<void>((resolve, reject) => {
      http
        .get({ host: '127.0.0.1', port, path: '/api/events', headers: { cookie } }, (res) => {
          res.on('data', (d) => (text += d));
          res.on('end', resolve);
        })
        .on('error', reject);
    });
    await vi.waitFor(() => expect(text).toContain('event: state\ndata: {"sessions":[]}'));
    server.push();
    await vi.waitFor(() => expect(text.match(/event: state/g)).toHaveLength(2));
    const { id } = devices.list()[0]!;
    devices.revoke(id);
    server.drop(id);
    await ended;
    expect((await ask('GET', '/api/state', { cookie })).status).toBe(401);
  });
});

describe('RemoteApi', () => {
  let log: unknown[];
  let running: boolean;
  const session = {
    id: 's1',
    name: 'Loja',
    cwd: '/w/loja',
    profile: 'claude-code',
    status: { state: 'terminou', origin: 'hook', confirmed: true, since: 0 },
    running: true,
    unread: false,
  } as unknown as SessionView;
  const build = (extra: Partial<RemoteApiOptions> = {}) =>
    new RemoteApi({
      sessions: {
        list: () => [session],
        get: (id) => (id === 's1' ? session : undefined),
        isRunning: () => running,
        start: (id) => void log.push(['start', id]),
        stop: async (id) => void log.push(['stop', id]),
        sendText: (id, text) => {
          log.push(['text', id, text]);
          return 'sent';
        },
        input: (id, data) => void log.push(['input', id, data]),
        answerPermission: async (...args) => {
          log.push(['answer', ...args]);
          return 'answered';
        },
        screenText: async () => 'tela',
      },
      prompts: { send: (id, text) => void log.push(['later', id, text]), isWaiting: () => false },
      accounts: {
        state: () => ({
          accounts: [
            {
              id: 'a',
              profile: 'claude-code',
              name: 'Claude',
              folder: '/home/eu/.claude',
              command: '',
              reserve: false,
              hidden: false,
              login: 'eu@exemplo.com',
              signedIn: true,
              limits: null,
            },
          ],
          exhausted: {},
        }),
        switchTo: async (...args) => void log.push(['account', ...args]),
      },
      transcript: async () => null,
      changes: async () => null,
      create: async (input) => {
        log.push(['create', input]);
        return { ...session, id: 's2' };
      },
      folders: () => ['/w/loja'],
      agents: () => ['claude-code'],
      language: () => 'pt-BR',
      computer: 'pc',
      ...extra,
    });
  const post = (api: RemoteApi, parts: string, body: Record<string, unknown> = {}) =>
    api.handle({ method: 'POST', parts: parts.split('/'), query: new URLSearchParams(), body });
  const get = (api: RemoteApi, parts: string) =>
    api.handle({
      method: 'GET',
      parts: parts.split('/'),
      query: new URLSearchParams(),
      body: {},
    });

  beforeEach(() => {
    log = [];
    running = true;
  });

  it('tells neither the folder nor the e-mail of an account', () => {
    const text = JSON.stringify(build().state());
    expect(text).toContain('"name":"Claude"');
    expect(text).not.toContain('eu@exemplo.com');
    expect(text).not.toContain('.claude"');
  });

  it('sends a text; a stopped session starts first, and gets it once ready', async () => {
    const api = build();
    expect(await post(api, 'sessions/s1/text', { text: 'oi' })).toEqual({ queued: false });
    running = false;
    expect(await post(api, 'sessions/s1/text', { text: 'volte' })).toEqual({ queued: true });
    expect(log).toEqual([
      ['text', 's1', 'oi'],
      ['start', 's1'],
      ['later', 's1', 'volte'],
    ]);
  });

  it('answers a permission and presses only the keys of a menu', async () => {
    const api = build();
    await post(api, 'sessions/s1/answer', { askId: 'p', choice: 'allow' });
    await post(api, 'sessions/s1/key', { key: 'escape' });
    expect(log).toEqual([
      ['answer', 's1', 'p', 'allow'],
      ['input', 's1', '\x1b'],
    ]);
    for (const [where, body] of [
      ['sessions/s1/answer', { askId: 'p', choice: 'tudo' }],
      ['sessions/s1/key', { key: 'rm -rf' }],
      ['sessions/s1/key', { key: 'constructor' }],
      ['sessions/s1/text', { text: '' }],
      ['sessions/nada/text', { text: 'x' }],
      ['sessions/s1/apagar', {}],
    ] as const) {
      await expect(post(api, where, body), where).rejects.toThrow();
    }
    expect(log).toHaveLength(2);
  });

  it('creates a session only in a folder the computer already uses', async () => {
    const api = build();
    const ask = { folder: '/w/loja', profile: 'claude-code', accountId: 'a', prompt: 'faça' };
    expect(await post(api, 'sessions', ask)).toEqual({ id: 's2' });
    expect(log).toEqual([
      ['create', { name: 'loja', cwd: '/w/loja', profile: 'claude-code', accountId: 'a' }],
      ['start', 's2'],
      ['later', 's2', 'faça'],
    ]);
    await expect(post(api, 'sessions', { ...ask, folder: '/etc' })).rejects.toThrow(
      'só pastas que você já usou',
    );
    await expect(post(api, 'sessions', { ...ask, profile: 'codex' })).rejects.toThrow();
    expect(log).toHaveLength(3);
  });

  it('gives the screen, and says when there is no repository or no conversation', async () => {
    const api = build();
    expect(await get(api, 'sessions/s1/screen')).toEqual({ text: 'tela' });
    expect(await get(api, 'sessions/s1/changes')).toMatchObject({ unavailable: true });
    expect(await get(api, 'sessions/s1/conversation')).toMatchObject({ messages: [] });
  });

  it('cuts a diff a phone could not show', async () => {
    const hunk = (id: string, count: number) => ({
      id,
      lines: Array.from({ length: count }, () => ({ kind: 'add', text: 'x' })),
    });
    const api = build({
      changes: async () =>
        ({
          base: 'head',
          truncated: false,
          files: [{ path: 'a', hunks: [hunk('1', 3000), hunk('2', 3000)] }],
        }) as never,
    });
    const answer = (await get(api, 'sessions/s1/changes')) as {
      truncated: boolean;
      files: Array<{ hunks: unknown[] }>;
    };
    expect(answer.truncated).toBe(true);
    expect(answer.files[0]!.hunks).toHaveLength(1);
  });
});

describe('readConversation', () => {
  const write = (lines: unknown[]) => {
    const file = path.join(dir, 'c.jsonl');
    fs.writeFileSync(file, lines.map((l) => JSON.stringify(l)).join('\n') + '\n{"type":"user');
    return file;
  };

  it('reads Claude Code: what was said, and the tools by what they act on', async () => {
    const at = '2027-01-01T10:00:00.000Z';
    const file = write([
      { type: 'user', timestamp: at, message: { content: 'Arrume o login' } },
      { type: 'user', isMeta: true, message: { content: 'interno' } },
      { type: 'user', message: { content: '<command-name>/clear</command-name>' } },
      {
        type: 'assistant',
        isSidechain: true,
        message: { content: [{ type: 'text', text: 'sub' }] },
      },
      {
        type: 'assistant',
        message: {
          content: [
            { type: 'thinking', thinking: 'hm' },
            { type: 'text', text: 'Vou rodar os testes.' },
            { type: 'tool_use', name: 'Bash', input: { command: 'npm test' } },
          ],
        },
      },
      { type: 'user', message: { content: [{ type: 'tool_result', content: 'ok' }] } },
    ]);
    const { messages, truncated } = await readConversation('claude-code', file);
    expect(truncated).toBe(false);
    expect(messages).toEqual([
      { from: 'user', text: 'Arrume o login', at: Date.parse(at) },
      { from: 'agent', text: 'Vou rodar os testes.', at: null },
      { from: 'tool', text: 'Bash: npm test', at: null },
    ]);
  });

  it('reads Codex', async () => {
    const item = (payload: unknown) => ({ type: 'response_item', payload });
    const said = (role: string, text: string) =>
      item({ type: 'message', role, content: [{ type: 'input_text', text }] });
    const file = write([
      said('developer', 'regras'),
      said('user', '# AGENTS.md instructions'),
      said('user', '<environment_context>x</environment_context>'),
      said('user', 'Oi'),
      item({ type: 'function_call', name: 'shell', arguments: '{"command":["ls","-la"]}' }),
      said('assistant', 'Pronto'),
    ]);
    expect((await readConversation('codex', file)).messages.map((m) => [m.from, m.text])).toEqual([
      ['user', 'Oi'],
      ['tool', 'shell: ls -la'],
      ['agent', 'Pronto'],
    ]);
  });

  it('reads only the end of a long file', async () => {
    const lines = Array.from({ length: 400 }, (_, i) => ({
      type: 'user',
      message: { content: `mensagem ${i}` },
    }));
    const all = await readConversation('claude-code', write(lines), 5000);
    expect(all.truncated).toBe(true);
    expect(all.messages.at(-1)!.text).toBe('mensagem 399');
    expect(all.messages.length).toBeLessThan(150);
  });
});
