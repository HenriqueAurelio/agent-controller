// The accounts of each provider: how much is spent in sight, the choice when a session is created,
// and going on in another one when the account runs out (ADR 0037). The accounts here are folders
// made by the test; nothing of who runs it is read. With EVIDENCES=1 it also takes the pictures.
import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import {
  createSession,
  launch,
  removeDir,
  ROOT,
  runInTerminal,
  screenText,
  tempDir,
} from './harness';

const SEND_HOOK = path.join(ROOT, 'tests', 'fixtures', 'send-hook.cjs');
const ID = '0f9d7c3e-1111-4222-8333-444455556666';
const HOUR = 3_600_000;
const PHASE = process.env.EVIDENCES_PHASE === 'antes' ? 'antes' : 'depois';
const OUT = process.env.EVIDENCES_DIR || path.join(ROOT, 'evidences', 'images');

async function shot(page: Page, name: string) {
  if (process.env.EVIDENCES !== '1') return;
  const dir = path.join(OUT, 'contas');
  fs.mkdirSync(dir, { recursive: true });
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(dir, `${name}-${PHASE}.png`) });
}

const write = (file: string, text: string) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};
const refusal = () =>
  `${JSON.stringify({
    type: 'assistant',
    timestamp: new Date().toISOString(),
    message: { model: '<synthetic>', id: 'x', usage: { input_tokens: 0, output_tokens: 0 } },
    quotaLimits: { status: 'rejected', resetsAt: Math.round((Date.now() + 2 * HOUR) / 1000) },
    error: 'rate_limit',
    isApiErrorMessage: true,
  })}\n`;

test('an account that runs out hands the session, and its conversation, to another one', async () => {
  test.setTimeout(150_000);
  const userData = tempDir('ac-e2e-contas-');
  const folder = tempDir('ac-e2e-contas-pasta-');
  const home = path.join(userData, 'home');
  const work = path.join(home, '.claude-work');
  const main = path.join(home, '.claude');
  for (const dir of [main, work]) write(path.join(dir, '.credentials.json'), '{}');
  const transcript = path.join(main, 'projects', 'p', `${ID}.jsonl`);
  const running = await launch(userData);
  const { page } = running;
  try {
    const rows = page.getByTestId('account-row');
    if (PHASE === 'depois') {
      await expect(rows).toHaveCount(2);
      await expect(rows.nth(1)).toHaveAccessibleName(/^Claude work/);

      // The choice of a new session is the account itself.
      await rows.first().click();
      const dialog = page.getByRole('dialog', { name: 'Nova sessão' });
      await expect(dialog.getByRole('radio', { name: /^Claude Claude Code/ })).toBeChecked();
      await expect(dialog.getByLabel('Comando')).toBeHidden();
      await shot(page, '01-nova-sessao');
      await dialog.getByLabel('Pasta').fill(folder);
      await dialog.getByLabel('Nome').fill('Pagamentos');
      await dialog.getByRole('button', { name: 'Criar e iniciar' }).click();
      await expect(dialog).toBeHidden();
    } else {
      await page.getByRole('button', { name: '+ Nova sessão' }).click();
      await shot(page, '01-nova-sessao');
      await page.getByRole('button', { name: 'Cancelar' }).click();
      await createSession(page, 'Pagamentos', folder);
      await shot(page, '02-uso-das-contas');
      await shot(page, '03-conta-esgotada');
      return;
    }
    const item = page.locator('.session-item', { hasText: 'Pagamentos' });
    const id = (await item.getAttribute('data-session-id'))!;
    await expect.poll(() => screenText(page, id), { timeout: 20_000 }).toMatch(/[>$#]/);
    await expect(item).toContainText('Claude');

    // The status line of the agent says how much is spent.
    const status = path.join(folder, 'status.cjs');
    write(
      status,
      `const net = require('net');
const [used, file] = process.argv.slice(2);
const s = net.connect(process.env.AGENTCTL_SOCKET, () => s.end(JSON.stringify({
  v: 1, session: process.env.AGENTCTL_SESSION_ID, source: 'claude-status',
  payload: { transcript_path: file, rate_limits: {
    five_hour: { used_percentage: Number(used), resets_at: Math.round(Date.now() / 1000) + 7200 },
    seven_day: { used_percentage: 31, resets_at: Math.round(Date.now() / 1000) + 300000 } } },
}) + '\\n'));
s.on('close', () => console.log('enviado ' + used));
`,
    );
    await runInTerminal(page, id, `node "${status}" 86 "${transcript}"`, 'enviado 86');
    const ring = (kind: string) => rows.first().locator(`[data-limit="${kind}"]`);
    await expect(ring('session')).toHaveAttribute('data-pct', '86');
    await expect(ring('weekly')).toHaveAttribute('data-pct', '31');
    // The numbers, and when each limit starts over, are on hover.
    await rows.first().hover();
    const card = page.getByRole('tooltip');
    await expect(card).toContainText('Limite de 5 horas: 86% usado');
    await expect(card).toContainText('Limite da semana: 31% usado');
    await expect(card.getByText(/^volta /)).toHaveCount(2);
    await shot(page, '02-uso-das-contas');

    // The plan refuses a request: the app offers the other account.
    write(transcript, refusal());
    await runInTerminal(page, id, `node "${SEND_HOOK}" Stop "${transcript}"`, 'hook Stop enviado');
    const banner = page.getByTestId('account-banner');
    await expect(banner).toContainText('A conta Claude esgotou.');
    await expect(ring('session')).toHaveAttribute('data-pct', '100');
    await shot(page, '03-conta-esgotada');
    await banner.getByRole('button', { name: 'Continuar na conta Claude work' }).click();

    await expect(banner).toBeHidden({ timeout: 20_000 });
    await expect(page.getByTestId('account-switch')).toContainText('Claude work');
    // The agent starts again in the folder of the other account.
    await expect.poll(() => screenText(page, id), { timeout: 20_000 }).toMatch(/[>$#]/);
    const show =
      process.platform === 'win32' ? 'echo [%CLAUDE_CONFIG_DIR%]' : 'echo [$CLAUDE_CONFIG_DIR]';
    await runInTerminal(page, id, show, `[${work}]`);
    await shot(page, '04-continuou-na-outra');
  } finally {
    await running.close();
    removeDir(userData);
    removeDir(folder);
  }
});
