// The screens that lost a feature when the app stopped growing into an IDE (ADR 0036), to attach
// to the pull request. They go to evidences/, which git ignores. It only runs when asked:
//
//   EVIDENCES=1 npm run test:e2e -- evidences-menos-ide.spec.ts
//
// `EVIDENCES_PHASE=antes`, run on a build of the code as it was, takes the "before" of each pair.
import fs from 'node:fs';
import path from 'node:path';
import { test } from '@playwright/test';
import { createSession, launch, makeRepo, removeDir, ROOT, tempDir } from './harness';

const PHASE = process.env.EVIDENCES_PHASE === 'antes' ? 'antes' : 'depois';
const OUT = process.env.EVIDENCES_DIR || path.join(ROOT, 'evidences', 'images');

test.skip(process.env.EVIDENCES !== '1', 'só com EVIDENCES=1');

test('evidences: what left with the IDE features', async () => {
  test.setTimeout(180_000);
  const userData = tempDir('ac-evid-data-');
  const base = tempDir('ac-');
  const loja = path.join(base, 'loja');
  fs.renameSync(makeRepo(), loja);
  fs.writeFileSync(path.join(loja, 'velho.txt'), 'linha um\nlinha 2 mudou\nlinha três\n');

  const running = await launch(userData);
  const { page } = running;
  const shot = async (name: string) => {
    const dir = path.join(OUT, 'menos-ide');
    fs.mkdirSync(dir, { recursive: true });
    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(dir, `${name}-${PHASE}.png`) });
  };

  try {
    const first = await createSession(page, 'Loja', loja);
    const second = await createSession(page, 'Testes', loja, 'Codex');
    await page.evaluate(
      (ids) => window.api.invoke('groups:create', 'Entrega', ids),
      [first, second],
    );
    await page.locator('.group-name').hover();
    await shot('01-lista-e-grupo');

    await page.locator('.session-header button[title^="Ver mudanças"]').click();
    await page.locator('.change-item', { hasText: 'velho.txt' }).click();
    await page
      .frameLocator('[data-testid="diff-frame"]')
      .locator('.view-line', { hasText: 'linha 2 mudou' })
      .first()
      .waitFor();
    await shot('02-arquivo-do-diff');

    await page.keyboard.press('Control+,');
    await page.getByRole('tab', { name: 'Editor' }).click();
    await page.waitForTimeout(1500);
    await shot('03-preferencias-do-editor');
  } finally {
    await running.close();
    removeDir(userData);
    removeDir(base);
  }
});
