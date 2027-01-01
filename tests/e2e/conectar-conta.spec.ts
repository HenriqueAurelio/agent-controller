// Connecting an account from the app (ADR 0041), with a script in place of the login of the agent:
// no test signs in for real. With EVIDENCES=1 it also takes the pictures.
import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { launch, removeDir, ROOT, tempDir } from './harness';

const PHASE = process.env.EVIDENCES_PHASE === 'antes' ? 'antes' : 'depois';

async function shot(page: Page, name: string) {
  if (process.env.EVIDENCES !== '1') return;
  const out = process.env.EVIDENCES_DIR || path.join(ROOT, 'evidences', 'images');
  fs.mkdirSync(path.join(out, 'conectar-conta'), { recursive: true });
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(out, 'conectar-conta', `${name}-${PHASE}.png`) });
}

test('a new computer connects an account in the browser, and one more with a name', async () => {
  test.setTimeout(120_000);
  const userData = tempDir('ac-e2e-conectar-');
  const home = path.join(userData, 'home');
  const { page, close } = await launch(userData, {
    AGENT_CONTROLLER_TEST_LOGIN: path.join(ROOT, 'tests', 'fixtures', 'fake-login.cjs'),
  });
  try {
    await shot(page, '01-computador-novo');
    if (PHASE === 'antes') {
      await page.keyboard.press('Control+,');
      const prefs = page.getByRole('dialog', { name: 'Preferências' });
      await prefs.getByRole('tab', { name: 'Contas' }).click();
      await shot(page, '02-conectar');
      await prefs.getByRole('tab', { name: 'Celular' }).click();
      await prefs.getByTestId('remote-enabled').check();
      await shot(page, '04-tailscale');
      return;
    }
    const empty = page.locator('.empty-state');
    await empty.getByRole('button', { name: 'Conectar conta' }).click();
    const dialog = page.getByRole('dialog', { name: 'Conectar conta' });
    await expect(dialog.getByLabel('Nome desta conta')).toBeHidden();
    await dialog.getByRole('button', { name: 'Conectar', exact: true }).click();
    await expect(dialog).toContainText('Autorize no navegador');
    await expect(dialog.getByRole('button', { name: 'Abrir a página de novo' })).toBeVisible();
    await shot(page, '02-conectar');
    await dialog.getByLabel('Se a página mostrar um código').fill('certo#1');
    await dialog.getByRole('button', { name: 'Enviar código' }).click();
    await expect(dialog).toContainText('Conta Claude conectada.');
    await shot(page, '03-conectada');
    await dialog.getByRole('button', { name: 'Concluir' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByTestId('account-row')).toHaveCount(1);
    await expect(empty.getByRole('button', { name: 'Conectar conta' })).toBeHidden();
    expect(fs.existsSync(path.join(home, '.claude', '.credentials.json'))).toBe(true);

    // One more: a name tells it from the first, and giving up leaves no account behind.
    await page.getByTestId('connect-account').click();
    await dialog.getByLabel('Nome desta conta').fill('Trabalho');
    await dialog.getByRole('button', { name: 'Conectar', exact: true }).click();
    await expect(dialog).toContainText('Autorize no navegador');
    await expect(page.getByTestId('account-row')).toHaveCount(2);
    await dialog.getByRole('button', { name: 'Cancelar' }).click();
    await expect(page.getByTestId('account-row')).toHaveCount(1);
    await expect.poll(() => fs.existsSync(path.join(home, '.claude-trabalho'))).toBe(false);

    // Away from home: the steps of Tailscale show while it is not on the computer.
    await page.keyboard.press('Control+,');
    const prefs = page.getByRole('dialog', { name: 'Preferências' });
    await prefs.getByRole('tab', { name: 'Celular' }).click();
    await prefs.getByTestId('remote-enabled').check();
    if (!(await prefs.getByTestId('remote-pair').isVisible())) {
      await expect(prefs.getByTestId('tailscale-steps')).toContainText('Tailscale');
    }
    await shot(page, '04-tailscale');
  } finally {
    await close();
    removeDir(userData);
  }
});
