import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  _electron,
  expect,
  type ElectronApplication,
  type Locator,
  type Page,
} from '@playwright/test';
import type { RendererApi } from '../../src/shared/ipc';

declare global {
  interface Window {
    api: RendererApi;
  }
}

export const ROOT = path.resolve(__dirname, '../..');

export interface RunningApp {
  app: ElectronApplication;
  page: Page;
  close(): Promise<void>;
}

export function tempDir(prefix: string): string {
  return fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
}

export function removeDir(dir: string): void {
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}

/**
 * Opens the app with a throwaway profile, in test mode: sessions run a plain shell instead of an
 * agent. `AGENT_CONTROLLER_EXE` points the tests at a packaged build; otherwise they run the
 * output of `npm run build`.
 */
export async function launch(
  userData: string,
  extraEnv: Record<string, string> = {},
): Promise<RunningApp> {
  const executablePath = process.env.AGENT_CONTROLLER_EXE || undefined;
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    // A parent Electron or agent must not leak its own switches into the app under test.
    if (value !== undefined && !/^(ELECTRON_|CLAUDE|AGENTCTL_)/.test(key)) env[key] = value;
  }
  const app = await _electron.launch({
    executablePath,
    args: [
      ...(executablePath ? [] : [ROOT]),
      ...(process.platform === 'linux' ? ['--no-sandbox'] : []),
    ],
    env: {
      ...env,
      AGENT_CONTROLLER_USER_DATA: userData,
      AGENT_CONTROLLER_AGENTCTL_DIR: path.join(userData, 'bin'),
      AGENT_CONTROLLER_TEST_SHELL: '1',
      ...extraEnv,
    },
  });
  const page = await app.firstWindow();
  await page.waitForSelector('.sidebar');
  return {
    app,
    page,
    close: async () => {
      const child = app.process();
      const exited = new Promise<void>((resolve) => {
        if (child.exitCode !== null || child.signalCode !== null) resolve();
        else child.once('exit', () => resolve());
      });
      const closed = Promise.all([app.close().catch(() => {}), exited]);
      // An app that does not end (on the Windows runner a terminal may hold it) is ended by force,
      // with its tree, so the next test is not left waiting for it.
      const late = await Promise.race([
        closed.then(() => false),
        new Promise<boolean>((resolve) => setTimeout(() => resolve(true), 15_000)),
      ]);
      if (!late || child.pid === undefined) return;
      if (process.platform === 'win32') {
        spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
      } else {
        child.kill('SIGKILL');
      }
      await exited;
    },
  };
}

export async function createSession(
  page: Page,
  name: string,
  cwd: string,
  profile = 'Claude Code',
) {
  await page.getByRole('button', { name: '+ Nova sessão' }).click();
  const dialog = page.getByRole('dialog', { name: 'Nova sessão' });
  await dialog.getByLabel('Pasta').fill(cwd);
  await dialog.getByLabel('Nome').fill(name);
  await dialog.getByRole('radio', { name: new RegExp(profile) }).check();
  await dialog.getByRole('button', { name: 'Criar e iniciar' }).click();
  await expect(dialog).toBeHidden();
  const item = page.locator('.session-item', { hasText: name });
  await expect(item).toHaveAttribute('aria-selected', 'true');
  // In test mode the "agent" is a shell, which sets no title: it stays in "iniciando" while alive.
  await expect(item).not.toHaveAttribute('data-state', 'parada');
  const id = (await item.getAttribute('data-session-id'))!;
  // Keys typed before the shell shows its prompt are lost on Linux: wait for it.
  await expect.poll(() => screenText(page, id), { timeout: 20_000 }).toMatch(/[>$#]/);
  return id;
}

/** Opens a screen or an action of the "more" menu of the list, by its test id. */
export async function openTool(page: Page, testId: string) {
  await page.getByTestId('more-menu').click();
  await page.getByTestId(testId).click();
}

/**
 * Opens something of the session in sight (queue, reviewer, checks, timeline): from its own button
 * in the header, which is there while it has something to show, or from the "more" menu.
 */
export async function openSessionTool(page: Page, selector: string) {
  const button = page.locator(`.session-header ${selector}`);
  if (await button.isVisible()) return button.click();
  await page.getByTestId('session-more').click();
  const id = /(queue|reviewer|checks|timeline)/.exec(selector)![1]!;
  await page
    .getByRole('menu')
    .locator(id === 'timeline' ? '.timeline-button' : `[data-testid="menu-${id}"]`)
    .click();
}

/** How many checkpoints the timeline of the session in sight has, as the menu of the header says. */
export async function expectTimeline(page: Page, count: string) {
  await page.getByTestId('session-more').click();
  await expect(page.locator('.timeline-button .count')).toHaveText(count, { timeout: 15_000 });
  await page.keyboard.press('Escape');
}

/** Shows the options of a new session that are folded at first. */
export const moreOptions = (dialog: Locator) => dialog.locator('.more-options > summary').click();

/** Stops the agent of a session the way the user does: there is no button, only the palette. */
export async function stop(page: Page, name: string) {
  await page.keyboard.press('Control+Shift+P');
  const palette = page.getByRole('dialog', { name: 'Paleta de comandos' });
  await palette.getByRole('option', { name: `Parar o agente de “${name}”` }).click();
  await expect(palette).toBeHidden();
}

export const screenText = (page: Page, sessionId: string) =>
  page.evaluate((id) => window.api.invoke('terminal:screenText', id), sessionId);

/**
 * Types into the visible terminal and waits for `expected` to show up on its screen. A line
 * longer than the terminal is wrapped on screen, so the line breaks are not compared.
 */
export async function runInTerminal(
  page: Page,
  sessionId: string,
  command: string,
  expected: string,
) {
  await page.locator('.terminal-host.visible').click();
  await page.keyboard.type(command);
  await page.keyboard.press('Enter');
  await expect
    .poll(async () => (await screenText(page, sessionId)).replace(/\r?\n/g, ''), {
      timeout: 20_000,
    })
    .toContain(expected);
}

/** Sets the title of the test shell, which is what tells a working agent from an idle one. */
export async function setTitle(page: Page, title: string) {
  await page.locator('.terminal-host.visible').click();
  // Whatever a prompt left on the line goes away first.
  await page.keyboard.press(process.platform === 'win32' ? 'Escape' : 'Control+U');
  await page.keyboard.type(
    process.platform === 'win32' ? `title ${title}` : `printf '\\033]0;%s\\007' '${title}'`,
  );
  await page.keyboard.press('Enter');
}

export function git(cwd: string, ...args: string[]): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

export function makeRepo(): string {
  const repo = tempDir('ac-e2e-repo-');
  git(repo, 'init', '-q', '-b', 'main');
  git(repo, 'config', 'user.email', 'e2e@example.com');
  git(repo, 'config', 'user.name', 'E2E');
  git(repo, 'config', 'commit.gpgsign', 'false');
  git(repo, 'config', 'core.autocrlf', 'false');
  fs.writeFileSync(path.join(repo, 'editado.ts'), 'export const valor = 1;\n');
  fs.writeFileSync(path.join(repo, 'removido.txt'), 'adeus\n');
  fs.writeFileSync(path.join(repo, 'velho.txt'), 'linha um\nlinha dois\nlinha três\n');
  fs.mkdirSync(path.join(repo, 'src'));
  fs.writeFileSync(path.join(repo, 'src', 'app.ts'), 'console.log("oi");\n');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'base');
  return repo;
}
