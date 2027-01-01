// A request by voice (ADR 0040), from the text on: the dictation belongs to the system, and no test
// has a voice. With EVIDENCES=1 it also takes the pictures.
import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { createSession, launch, removeDir, ROOT, screenText, tempDir } from './harness';

test('what was said shows before it is done, and goes to the session it names', async () => {
  test.setTimeout(120_000);
  const userData = tempDir('ac-e2e-voz-');
  const folder = tempDir('ac-e2e-voz-pasta-');
  const running = await launch(userData);
  const { page } = running;
  const shot = async (name: string) => {
    if (process.env.EVIDENCES !== '1') return;
    const out = process.env.EVIDENCES_DIR || path.join(ROOT, 'evidences', 'images');
    fs.mkdirSync(path.join(out, 'voz'), { recursive: true });
    await page.screenshot({ path: path.join(out, 'voz', `${name}-depois.png`) });
  };
  try {
    const shop = await createSession(page, 'Loja', folder);
    await createSession(page, 'Relatório', folder);

    await page.getByTestId('voice-button').click();
    const dialog = page.getByRole('dialog', { name: 'Pedir por voz' });
    const field = dialog.getByLabel('Fale ou escreva um pedido');
    await expect(field).toBeFocused();
    await expect(dialog.getByRole('button', { name: 'Confirmar' })).toBeDisabled();
    await field.fill('Manda para a loja: echo por-voz');
    await expect(dialog.getByTestId('voice-intent')).toHaveText('Enviar a Loja:echo por-voz');
    await shot('01-pedido');
    // Nothing goes before the user confirms.
    expect(await screenText(page, shop)).not.toContain('por-voz');
    await field.press('Enter');
    await expect(dialog).toBeHidden();
    await expect(page.locator(`.session-item[data-session-id="${shop}"]`)).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect.poll(() => screenText(page, shop), { timeout: 20_000 }).toContain('por-voz');

    await page.keyboard.press('Control+Shift+L');
    await field.fill('abrir relatório');
    await expect(dialog.getByTestId('voice-intent')).toHaveText('Abrir Relatório');
    await field.press('Enter');
    await expect(page.locator('.session-item[aria-selected="true"]')).toContainText('Relatório');

    await page.keyboard.press('Control+Shift+L');
    await field.fill(`nova sessão em ${path.basename(folder)}: echo nasceu-da-voz`);
    await dialog.getByRole('button', { name: 'Confirmar' }).click();
    await expect(page.locator('.session-item')).toHaveCount(3);
  } finally {
    await running.close();
    removeDir(userData);
    removeDir(folder);
  }
});
