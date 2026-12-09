import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  applyUserEnv,
  envCommand,
  parseEnvOutput,
  resolveUserEnv,
  shouldResolveUserEnv,
  userVariables,
} from '../../src/core/env/userEnv';
import type { RunResult } from '../../src/core/tools/ToolRunner';

const base = { packaged: true, stdoutIsTTY: false, env: {}, testMode: false };

function result(stdout: string, extra: Partial<RunResult> = {}): RunResult {
  return {
    exitCode: 0,
    stdout,
    stderr: '',
    output: stdout,
    truncated: false,
    timedOut: false,
    cancelled: false,
    durationMs: 1,
    ...extra,
  };
}

describe('when the app reads the environment of the shell', () => {
  it('on Linux, only when it was not started from a terminal', () => {
    expect(shouldResolveUserEnv({ ...base, platform: 'linux' })).toBe(true);
    expect(shouldResolveUserEnv({ ...base, platform: 'linux', stdoutIsTTY: true })).toBe(false);
    // The copy that let go of the terminal has that terminal's environment.
    const detached = { ...base, platform: 'linux' as const, env: { AURELIUM_DETACHED: '1' } };
    expect(shouldResolveUserEnv(detached)).toBe(false);
  });

  it('on Windows, always; never in development, in the tests or on other systems', () => {
    expect(shouldResolveUserEnv({ ...base, platform: 'win32', stdoutIsTTY: true })).toBe(true);
    expect(shouldResolveUserEnv({ ...base, platform: 'linux', packaged: false })).toBe(false);
    expect(shouldResolveUserEnv({ ...base, platform: 'win32', testMode: true })).toBe(false);
    expect(shouldResolveUserEnv({ ...base, platform: 'darwin' })).toBe(false);
  });
});

describe('reading what the shell printed', () => {
  const marker = '__M__';

  it('keeps what is between the markers, whatever the profile printed around them', () => {
    const out = `Welcome!\n${marker}A=1\0B=x=y\0MULTI=one\ntwo\0${marker}bye`;
    expect(parseEnvOutput(out, marker)).toEqual({ A: '1', B: 'x=y', MULTI: 'one\ntwo' });
  });

  it('leaves out entries with no name, as cmd keeps the folder of each drive', () => {
    expect(parseEnvOutput(`${marker}=C:=C:\\\0Path=C:\\bin${marker}`, marker)).toEqual({
      Path: 'C:\\bin',
    });
  });

  it('is null when the shell did not get to print both markers', () => {
    expect(parseEnvOutput('bash: something failed', marker)).toBeNull();
    expect(parseEnvOutput(`${marker}A=1`, marker)).toBeNull();
  });

  it("keeps only the user's variables: not the shell's own, not the app's", () => {
    const found = {
      PATH: '/home/u/.nvm/bin:/usr/bin',
      NVM_DIR: '/home/u/.nvm',
      SHLVL: '2',
      PWD: '/home/u',
      _: '/usr/bin/env',
      ELECTRON_RUN_AS_NODE: '1',
      PSModulePath: 'C:\\pwsh\\Modules',
    };
    expect(userVariables(found)).toEqual({
      PATH: '/home/u/.nvm/bin:/usr/bin',
      NVM_DIR: '/home/u/.nvm',
    });
  });

  it('puts the variables in place and says which changed', () => {
    const target: NodeJS.ProcessEnv = { PATH: '/usr/bin', HOME: '/home/u' };
    expect(applyUserEnv(target, { PATH: '/x:/usr/bin', HOME: '/home/u', GOPATH: '/g' })).toEqual([
      'PATH',
      'GOPATH',
    ]);
    expect(target).toEqual({ PATH: '/x:/usr/bin', HOME: '/home/u', GOPATH: '/g' });
  });
});

describe('the environment of a terminal opened now', () => {
  it('on Windows, the shell starts from the PATH Windows keeps now', async () => {
    let seen: NodeJS.ProcessEnv | undefined;
    const found = await resolveUserEnv({
      platform: 'win32',
      env: { PATH: 'C:\\old', USERPROFILE: 'C:\\Users\\u' },
      registryPath: async () => 'C:\\Windows;C:\\Users\\u\\bin',
      run: async (command, options) => {
        seen = options.env;
        const marker = /'(__AURELIUM_ENV_\w+__)'/.exec(command)![1]!;
        return result(`${marker}Path=C:\\Windows;C:\\Users\\u\\bin\0FNM=1${marker}`);
      },
    });
    expect(seen).toEqual({ Path: 'C:\\Windows;C:\\Users\\u\\bin', USERPROFILE: 'C:\\Users\\u' });
    expect(found).toEqual({
      env: { Path: 'C:\\Windows;C:\\Users\\u\\bin', FNM: '1' },
      complete: true,
    });
  });

  it('without an answer from the shell, keeps what it could read and says why', async () => {
    const found = await resolveUserEnv({
      platform: 'win32',
      env: { Path: 'C:\\old' },
      registryPath: async () => 'C:\\new',
      run: async () => result('', { exitCode: null, timedOut: true }),
    });
    expect(found).toEqual({ env: { Path: 'C:\\new' }, complete: false, reason: 'timeout' });

    const failed = await resolveUserEnv({
      platform: 'linux',
      env: {},
      run: async () => result('', { exitCode: 127, stderr: 'zsh: not found' }),
    });
    expect(failed).toEqual({ env: {}, complete: false, reason: 'exit 127: zsh: not found' });
  });

  describe.runIf(process.platform === 'linux')('Linux, with a real bash', () => {
    let home = '';
    afterEach(() => fs.rmSync(home, { recursive: true, force: true }));

    function bashrc(content: string): NodeJS.ProcessEnv {
      home = fs.mkdtempSync(path.join(os.tmpdir(), 'user-env-'));
      fs.writeFileSync(path.join(home, '.bashrc'), content);
      return { ...process.env, HOME: home, SHELL: '/bin/bash' };
    }

    it('reads what .bashrc sets, even when it prints text', async () => {
      const env = bashrc(
        [
          'echo "Bem-vindo"',
          'export NVM_DIR="$HOME/.nvm"',
          'export PATH="$HOME/.nvm/bin:$PATH"',
          "export MULTI=$'one\\ntwo'",
        ].join('\n'),
      );
      const found = await resolveUserEnv({ platform: 'linux', env });
      expect(found.complete).toBe(true);
      expect(found.env.NVM_DIR).toBe(`${home}/.nvm`);
      expect(found.env.PATH?.startsWith(`${home}/.nvm/bin:`)).toBe(true);
      expect(found.env.MULTI).toBe('one\ntwo');
      expect(found.env.SHLVL).toBeUndefined();
    });

    it('goes on without it when .bashrc takes too long', async () => {
      const env = bashrc('sleep 30\nexport LATE=1\n');
      const found = await resolveUserEnv({ platform: 'linux', env, timeoutMs: 1000 });
      expect(found).toEqual({ env: {}, complete: false, reason: 'timeout' });
    });

    it('goes on without it when the shell does not exist', async () => {
      const env = { ...bashrc(''), SHELL: '/nowhere/zsh' };
      const found = await resolveUserEnv({ platform: 'linux', env });
      expect(found.complete).toBe(false);
      expect(found.env).toEqual({});
    });
  });

  it.runIf(process.platform === 'win32')(
    'Windows, with a real PowerShell',
    async () => {
      const found = await resolveUserEnv({
        env: { ...process.env, AURELIUM_TEST_VAR: 'com espaço; e "aspas"' },
        registryPath: async () => process.env.Path ?? process.env.PATH ?? '',
        timeoutMs: 60_000,
      });
      expect(found.reason).toBeUndefined();
      expect(found.env.AURELIUM_TEST_VAR).toBe('com espaço; e "aspas"');
      // Where the PATH starts is the profile's to say (the runner's changes it); that the shell
      // starts from the registry's is checked above, without a real profile in the way.
      expect(found.env.Path).toBeTruthy();
    },
    90_000,
  );

  it('prints the variables between the markers in each shell', () => {
    expect(envCommand('linux', '__M__')).toBe("printf '%s' __M__; env -0; printf '%s' __M__");
    expect(envCommand('win32', '__M__')).toContain('GetEnvironmentVariables()');
  });
});
