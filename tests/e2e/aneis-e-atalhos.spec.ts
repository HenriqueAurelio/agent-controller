// The use of each account as a ring around the mark of its provider, taking an account out of the
// list, and the keys of each action shown in the menus. The accounts are folders made by the test.
// With EVIDENCES=1 it also takes the pictures.
import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { accountId } from '../../src/core/accounts/folders';
import { createSession, launch, removeDir, ROOT, runInTerminal, tempDir } from './harness';

const HOUR = 3_600_000;
const PHASE = process.env.EVIDENCES_PHASE === 'antes' ? 'antes' : 'depois';
const OUT = process.env.EVIDENCES_DIR || path.join(ROOT, 'evidences', 'images');

async function shot(page: Page, name: string) {
  if (process.env.EVIDENCES !== '1') return;
  const dir = path.join(OUT, 'aneis-e-atalhos');
  fs.mkdirSync(dir, { recursive: true });
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(dir, `${name}-${PHASE}.png`) });
}

test('rings show the use, an account leaves the list, and the menus teach the keys', async () => {
  test.setTimeout(120_000);
  const userData = tempDir('ac-e2e-aneis-');
  const folder = tempDir('ac-e2e-aneis-pasta-');
  const home = path.join(userData, 'home');
  const limits: Record<string, unknown> = {};
  const add = (profile: 'claude-code' | 'codex', name: string, session: number, weekly: number) => {
    const dir = path.join(home, name);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, profile === 'codex' ? 'auth.json' : '.credentials.json'), '{}');
    const at = Date.now();
    limits[accountId(profile, dir)] = {
      session: { usedPct: session, resetsAt: at + 2 * HOUR },
      weekly: { usedPct: weekly, resetsAt: at + 80 * HOUR },
      at,
    };
  };
  add('claude-code', '.claude-ana-estudo', 32, 12);
  add('claude-code', '.claude-ana-trabalho', 86, 41);
  add('claude-code', '.claude-antiga', 100, 70);
  add('codex', '.codex', 8, 66);
  fs.writeFileSync(
    path.join(userData, 'account-limits.json'),
    JSON.stringify({ version: 1, limits }),
  );
  const running = await launch(userData);
  const { page } = running;
  try {
    const rows = page.getByTestId('account-row');
    await expect(rows).toHaveCount(4);
    const id = await createSession(page, 'Pagamentos', folder, 'ana estudo');
    const work = rows.nth(1);

    // The mascot of Claude Code is drawn with blocks most fonts do not have.
    const mascot = path.join(folder, 'mascote.cjs');
    fs.writeFileSync(
      mascot,
      "console.log('\\x1b[38;2;215;119;87m ▐▛███▜▌\\n▝▜█████▛▘\\n  ▘▘ ▝▝\\x1b[0m\\npronto');",
    );
    await runInTerminal(page, id, `node "${mascot}"`, 'pronto');
    if (PHASE === 'depois') {
      const fonts = await page.evaluate(() =>
        [...document.fonts].map((f) => `${f.family.replaceAll('"', '')} ${f.status}`),
      );
      expect(fonts).toContain('Aurelium Blocks loaded');
    }
    await work.hover();
    await shot(page, '01-uso-das-contas');

    if (PHASE === 'depois') {
      await expect(work.locator('[data-limit="session"]')).toHaveAttribute('data-pct', '86');
      await expect(work.locator('.account-initials')).toHaveText('AT');
      await expect(rows.nth(3).locator('.account-initials')).toHaveCount(0);
      const card = page.getByRole('tooltip');
      await expect(card).toContainText('Claude ana trabalho');
      await expect(card).toContainText('Limite da semana: 41% usado');
      await page.mouse.move(600, 300);
      await expect(card).toBeHidden();
    }

    await rows.first().click();
    const dialog = page.getByRole('dialog', { name: 'Nova sessão' });
    await expect(dialog.getByRole('radio')).toHaveCount(4);
    await shot(page, '02-nova-sessao');
    await dialog.getByRole('button', { name: 'Cancelar' }).click();

    await page.getByTestId('more-menu').click();
    const overview = page.getByTestId('overview-button');
    if (PHASE === 'depois') {
      await expect(overview).toContainText('(Ctrl+Shift+O)');
      // Every item of both menus has a key of its own.
      const items = page.getByRole('menuitem');
      await expect(items.locator('.menu-shortcut')).toHaveCount(await items.count());
    }
    await shot(page, '03-menu-do-app');
    await page.keyboard.press('Escape');
    await page.getByTestId('session-more').click();
    await expect(page.getByTestId('menu-queue')).toBeVisible();
    if (PHASE === 'depois') {
      const items = page.getByRole('menuitem');
      await expect(items.locator('.menu-shortcut')).toHaveCount(await items.count());
    }
    await shot(page, '04-menu-da-sessao');
    await page.keyboard.press('Escape');

    await page.keyboard.press('Control+,');
    const prefs = page.getByRole('dialog', { name: 'Preferências' });
    await prefs.getByRole('tab', { name: 'Contas' }).click();
    if (PHASE === 'depois') {
      await prefs.getByRole('button', { name: 'Remover da lista' }).nth(2).click();
      await expect(rows).toHaveCount(3);
      await expect(prefs.getByText('Contas removidas da lista')).toBeVisible();
      await expect(prefs.getByRole('button', { name: 'Devolver à lista' })).toBeHidden();
      expect(fs.existsSync(path.join(home, '.claude-antiga', '.credentials.json'))).toBe(true);
    } else await prefs.getByRole('button', { name: 'Ocultar' }).nth(2).click();
    await shot(page, '05-remover-conta');
    if (PHASE === 'antes') return;
    await page.keyboard.press('Escape');

    // The keys the menus show do what the items do.
    for (const [keys, title] of [
      ['Control+Shift+Q', /fila/i],
      ['Control+Shift+D', /revis/i],
      ['Control+Shift+X', /verifica/i],
      ['Control+Shift+A', /grupo/i],
    ] as const) {
      await page.keyboard.press(keys);
      await expect(page.getByRole('dialog', { name: title })).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
    }
  } finally {
    await running.close();
    removeDir(userData);
    removeDir(folder);
  }
});
