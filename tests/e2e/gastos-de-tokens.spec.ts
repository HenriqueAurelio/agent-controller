import path from 'node:path';
import { expect, test } from '@playwright/test';
import { writeTranscript } from './gastos-helpers';
import {
  createSession,
  launch,
  removeDir,
  ROOT,
  runInTerminal,
  tempDir,
  openTool,
} from './harness';

const SEND_HOOK = path.join(ROOT, 'tests', 'fixtures', 'send-hook.cjs');

test('the spend screen ranks sessions, models and parts, and keeps closed sessions', async () => {
  test.setTimeout(180_000);
  const userData = tempDir('ac-e2e-gastos-');
  const folder = tempDir('ac-e2e-gastos-pasta-');
  const running = await launch(userData);
  const { page } = running;
  try {
    const api = await createSession(page, 'API', folder);
    // Opus: 1M of input in a command ($4) and 100K of output in an edit ($2).
    const apiFile = writeTranscript(folder, 'api', [
      { model: 'claude-opus-5-5', tools: ['Bash'], input: 1_000_000 },
      { model: 'claude-opus-5-5', tools: ['Edit'], output: 100_000 },
    ]);
    await runInTerminal(page, api, `node "${SEND_HOOK}" Stop "${apiFile}"`, 'hook Stop enviado');

    const docs = await createSession(page, 'Docs', folder);
    // Sonnet: 100K of output in text, two days ago ($1).
    const docsFile = writeTranscript(folder, 'docs', [
      { model: 'claude-sonnet-5-5', output: 100_000, daysAgo: 2 },
    ]);
    await runInTerminal(page, docs, `node "${SEND_HOOK}" Stop "${docsFile}"`, 'hook Stop enviado');

    await openTool(page, 'usage-button');
    const view = page.getByTestId('usage-view');
    await expect(view).toBeVisible();
    await expect(view.getByTestId('usage-total-cost')).toContainText(/7[.,]00/);

    const sessions = view.getByTestId('usage-sessions').getByTestId('usage-row');
    await expect(sessions).toHaveCount(2);
    await expect(sessions.nth(0)).toContainText('API');
    await expect(sessions.nth(0)).toContainText(/6[.,]00/);
    await expect(sessions.nth(1)).toContainText('Docs');

    const parts = view.getByTestId('usage-parts').getByTestId('usage-row');
    await expect(parts.nth(0)).toContainText('Comandos no terminal');
    await expect(parts.nth(1)).toContainText('Editar arquivos');
    await expect(parts.nth(2)).toContainText('Responder e pensar');

    const models = view.getByTestId('usage-models').getByTestId('usage-row');
    await expect(models.nth(0)).toContainText('claude-opus-5-5');
    await expect(models.nth(1)).toContainText('claude-sonnet-5-5');

    // Today only: the answer of two days ago is left out.
    await view.getByTestId('usage-period-today').click();
    await expect(view.getByTestId('usage-total-cost')).toContainText(/6[.,]00/);
    await view.getByTestId('usage-period-7d').click();

    // A closed session stays in the report, marked, until it is forgotten.
    // Closing it picks another session, which takes the screen away, as with the other screens.
    await page.evaluate((id) => window.api.invoke('sessions:remove', id), docs);
    await expect(view).toBeHidden();
    await openTool(page, 'usage-button');
    await expect(sessions.nth(1)).toContainText('fechada');
    await view.getByTestId('usage-clear-closed').click();
    await expect(sessions).toHaveCount(1);

    // A session still in the list opens from its row.
    await sessions.nth(0).click();
    await expect(view).toBeHidden();
    await expect(page.locator(`.session-item[data-session-id="${api}"]`)).toHaveAttribute(
      'aria-selected',
      'true',
    );

    // The shortcut opens and closes it.
    await page.keyboard.press('Control+Shift+Y');
    await expect(view).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(view).toBeHidden();
  } finally {
    await running.close();
    removeDir(userData);
    removeDir(folder);
  }
});
