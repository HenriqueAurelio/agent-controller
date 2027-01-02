import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { linuxCommand, wingetCommand } from '../../src/core/setup/toolCommands';
import { ToolSetup } from '../../src/core/setup/ToolSetup';
import type { SetupState, SetupTool } from '../../src/shared/setup';

const FAKE = path.resolve('tests/fixtures/fake-tailscale.cjs');

describe('ToolSetup', () => {
  let home: string;
  let installed: boolean;
  let refuse: boolean;
  let installs: number;
  let states: (SetupState | null)[];
  let setup: ToolSetup;
  const file = () => path.join(home, 'tailscale-state');
  const last = () => states.at(-1);
  const steps = () => states.map((s) => s?.step).filter((s, i, all) => s !== all[i - 1]);
  const until = (check: () => void) => vi.waitFor(check, { timeout: 20_000, interval: 50 });

  const make = (tool: SetupTool) => {
    setup = new ToolSetup({
      tool,
      cwd: home,
      serviceMs: 1_000,
      commands: {
        find: () => (installed ? [process.execPath, FAKE] : null),
        install: () => {
          installs++;
          installed = !refuse;
          return { file: process.execPath, args: [FAKE, 'install', ...(refuse ? ['refuse'] : [])] };
        },
        openClient: () => {},
      },
    });
    setup.on('changed', (state) => states.push(state));
  };

  beforeEach(() => {
    home = fs.mkdtempSync(path.join(os.tmpdir(), 'ac-setup-'));
    vi.stubEnv('FAKE_TAILSCALE', home);
    installed = false;
    refuse = false;
    installs = 0;
    states = [];
  });
  afterEach(async () => {
    await setup.cancel();
    vi.unstubAllEnvs();
    fs.rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  });

  it('a new computer: installs Tailscale, shows the page, and is in once it is authorized', async () => {
    make('tailscale');
    const ended = setup.start();
    await until(() => expect(last()?.url).toBe('https://login.tailscale.com/a/0123456789abcdef'));
    // Asked again in the middle, it goes on with the one in course.
    await setup.start();
    fs.writeFileSync(file(), 'Running');
    await ended;
    expect(steps()).toEqual(['installing', 'waiting', 'done']);
    expect(installs).toBe(1);
  });

  it('what is already connected is left alone', async () => {
    installed = true;
    fs.writeFileSync(file(), 'Running');
    make('tailscale');
    await setup.start();
    expect(last()?.step).toBe('done');
    expect(installs).toBe(0);
  });

  // On Linux the preparation runs again, and the stand-in starts over from there.
  it.runIf(process.platform !== 'linux')('turned off, it is turned on with no login', async () => {
    installed = true;
    fs.writeFileSync(file(), 'Stopped');
    make('tailscale');
    await setup.start();
    expect(last()).toMatchObject({ step: 'done' });
    expect(states.every((s) => !s?.url)).toBe(true);
  });

  it('a refused permission says so, and may be tried again', async () => {
    refuse = true;
    make('tailscale');
    await setup.start();
    expect(last()).toMatchObject({ step: 'failed', detail: 'O instalador foi cancelado.' });
    await setup.start();
    expect(installs).toBe(2);
  });

  it('giving up on the page ends the login', async () => {
    installed = true;
    make('tailscale');
    const ended = setup.start();
    await until(() => expect(last()?.url).toBeTruthy());
    await setup.cancel();
    await ended;
    expect(last()).toBeNull();
  });

  it('git needs no login', async () => {
    make('git');
    await setup.start();
    expect(steps()).toEqual(['installing', 'done']);
  });
});

describe('the commands of each system', () => {
  it('Linux: asks in the window of the system, and only where it exists', () => {
    const has = (name: string) => `/usr/bin/${name}`;
    const tailscale = linuxCommand('tailscale', "a'b", has)!;
    expect(tailscale.file).toBe('/usr/bin/pkexec');
    expect(tailscale.args[0]).toBe('--disable-internal-agent');
    // The user goes as an argument, never inside the script.
    expect(tailscale.args.at(-1)).toBe("a'b");
    expect(tailscale.args.slice(0, -1).join(' ')).not.toContain("a'b");
    expect(linuxCommand('git', 'a', has)!.args).toContain('/usr/bin/apt-get');
    expect(linuxCommand('git', 'a', (n) => (n === 'pkexec' ? n : null))).toBeNull();
    expect(linuxCommand('tailscale', 'a', () => null)).toBeNull();
  });

  it('Windows: nothing to run without winget', () => {
    const local = fs.mkdtempSync(path.join(os.tmpdir(), 'ac-winget-'));
    const apps = path.join(local, 'Microsoft', 'WindowsApps');
    expect(wingetCommand('git', { LOCALAPPDATA: local })).toBeNull();
    fs.mkdirSync(apps, { recursive: true });
    fs.writeFileSync(path.join(apps, 'winget.exe'), '');
    const command = wingetCommand('tailscale', { LOCALAPPDATA: local })!;
    expect(command.file).toBe(path.join(apps, 'winget.exe'));
    expect(command.args).toContain('Tailscale.Tailscale');
    fs.rmSync(local, { recursive: true });
  });
});
