// The token spend screen, photographed. It only runs when asked:
//
//   EVIDENCES=1 npx playwright test --config tests/e2e/playwright.config.ts evidences-gastos-de-tokens.spec.ts
//
// `EVIDENCES_PHASE=antes`, run on a build of the code as it was, takes the "before": the same
// sessions, with no screen to see what they spent.
import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { writeTranscript } from './gastos-helpers';
import {
  createSession,
  launch,
  makeRepo,
  removeDir,
  ROOT,
  runInTerminal,
  tempDir,
  openTool,
} from './harness';

const PHASE = process.env.EVIDENCES_PHASE === 'antes' ? 'antes' : 'depois';
const OUT = path.join(
  process.env.EVIDENCES_DIR || path.join(ROOT, 'evidences', 'images'),
  'gastos-de-tokens',
);
const SEND_HOOK = path.join(ROOT, 'tests', 'fixtures', 'send-hook.cjs');

test.skip(process.env.EVIDENCES !== '1', 'só com EVIDENCES=1');

/** A Codex rollout: a model, and one token count per request after the tools it called. */
function writeRollout(
  dir: string,
  requests: Array<{ tools: string[]; input: number; output: number }>,
) {
  const file = path.join(dir, 'rollout-codex.jsonl');
  const at = new Date().toISOString();
  let total = 0;
  const lines = [
    JSON.stringify({ timestamp: at, type: 'turn_context', payload: { model: 'gpt-6-astra' } }),
  ];
  for (const r of requests) {
    for (const name of r.tools) {
      lines.push(
        JSON.stringify({
          timestamp: at,
          type: 'response_item',
          payload: { type: 'custom_tool_call', name, input: '' },
        }),
      );
    }
    total += r.input + r.output;
    lines.push(
      JSON.stringify({
        timestamp: at,
        type: 'event_msg',
        payload: {
          type: 'token_count',
          info: {
            total_token_usage: { total_tokens: total },
            last_token_usage: {
              input_tokens: r.input,
              cached_input_tokens: 0,
              output_tokens: r.output,
            },
          },
          rate_limits: { primary: { used_percent: 23 } },
        },
      }),
    );
  }
  fs.writeFileSync(file, lines.join('\n') + '\n');
  return file;
}

async function hook(page: Page, id: string, file: string) {
  await page.locator(`.session-item[data-session-id="${id}"]`).click();
  await runInTerminal(page, id, `node "${SEND_HOOK}" Stop "${file}"`, 'hook Stop enviado');
}

test('evidences: token spend by session, task, model and part', async () => {
  test.setTimeout(240_000);
  const userData = tempDir('ac-evid-gastos-');
  const repo = makeRepo();
  const files = tempDir('ac-evid-gastos-conversas-');
  const running = await launch(userData);
  const { page } = running;
  try {
    // A card of the board that became a session: its spend shows under "by task".
    const board = await page.evaluate(
      (cwd) =>
        window.api.invoke('tasks:create', {
          cwd,
          profile: 'claude-code',
          isolated: false,
          base: 'main',
          drafts: [{ title: 'Corrigir login com SSO', description: '' }],
        }),
      repo,
    );
    const taskId = board.tasks[0]!.id;
    await page.evaluate((id) => window.api.invoke('tasks:start', [id]), taskId);
    let taskSession = '';
    await expect
      .poll(async () => {
        const tasks = (await page.evaluate((cwd) => window.api.invoke('tasks:list', cwd), repo))
          .tasks;
        taskSession = tasks.find((t) => t.id === taskId)?.sessionId ?? '';
        return taskSession;
      })
      .not.toBe('');

    const refactor = await createSession(page, 'Refatorar pagamentos', repo);
    const docs = await createSession(page, 'Documentação', repo);
    const codex = await createSession(page, 'Revisão (Codex)', repo, 'Codex');

    const spread = (days: number[], answer: Parameters<typeof writeTranscript>[2][number]) =>
      days.map((daysAgo) => ({ ...answer, daysAgo }));
    const refactorFile = writeTranscript(files, 'refatorar', [
      ...spread([6, 5, 3, 1, 0], {
        model: 'claude-opus-5-5',
        tools: ['Bash'],
        input: 40_000,
        cacheRead: 2_400_000,
        output: 6_000,
      }),
      ...spread([5, 3, 0], {
        model: 'claude-opus-5-5',
        tools: ['Edit'],
        input: 20_000,
        cacheRead: 1_800_000,
        output: 24_000,
      }),
      ...spread([4, 1], {
        model: 'claude-opus-5-5',
        tools: ['Read', 'Grep'],
        input: 60_000,
        cacheRead: 900_000,
        output: 2_000,
      }),
      {
        model: 'claude-opus-5-5',
        tools: ['Agent'],
        input: 10_000,
        cacheRead: 600_000,
        output: 3_000,
        daysAgo: 2,
      },
    ]);
    const taskFile = writeTranscript(files, 'tarefa', [
      ...spread([2, 1, 0], {
        model: 'claude-sonnet-5-5',
        tools: ['Bash'],
        input: 30_000,
        cacheRead: 1_500_000,
        output: 9_000,
      }),
      ...spread([1, 0], {
        model: 'claude-sonnet-5-5',
        tools: ['Edit'],
        input: 15_000,
        cacheRead: 800_000,
        output: 30_000,
      }),
      { model: 'claude-sonnet-5-5', input: 5_000, cacheRead: 400_000, output: 12_000, daysAgo: 0 },
    ]);
    const docsFile = writeTranscript(files, 'docs', [
      ...spread([3, 0], {
        model: 'claude-haiku-5-5',
        tools: ['Read'],
        input: 80_000,
        cacheRead: 300_000,
        output: 15_000,
      }),
      { model: 'claude-haiku-5-5', input: 5_000, cacheRead: 100_000, output: 40_000, daysAgo: 0 },
    ]);
    const codexFile = writeRollout(files, [
      { tools: ['exec'], input: 120_000, output: 4_000 },
      { tools: ['exec', 'apply_patch'], input: 160_000, output: 12_000 },
      { tools: [], input: 90_000, output: 8_000 },
    ]);
    await hook(page, refactor, refactorFile);
    await hook(page, taskSession, taskFile);
    await hook(page, docs, docsFile);
    await hook(page, codex, codexFile);

    fs.mkdirSync(OUT, { recursive: true });
    const shot = (name: string) =>
      page.screenshot({ path: path.join(OUT, `${name}-${PHASE}.png`) });

    if (PHASE === 'antes') {
      // There is nowhere to see the spend: only the share of the context, per session.
      await shot('01-tela-de-gastos');
      return;
    }
    await openTool(page, 'usage-button');
    const view = page.getByTestId('usage-view');
    await expect(view.getByTestId('usage-sessions').getByTestId('usage-row')).toHaveCount(4);
    await expect(view.getByTestId('usage-tasks')).toContainText('Corrigir login com SSO');
    await shot('01-tela-de-gastos');

    await view.getByTestId('usage-metric-tokens').click();
    await expect(view.getByTestId('usage-metric-tokens')).toHaveAttribute('aria-checked', 'true');
    await shot('02-por-tokens');

    await view.getByTestId('usage-period-today').click();
    await expect(view.getByTestId('usage-period-today')).toHaveAttribute('aria-checked', 'true');
    await expect(view.getByTestId('usage-days').locator('.usage-day')).toHaveCount(1);
    await shot('03-so-hoje');
  } finally {
    await running.close();
    removeDir(userData);
    removeDir(repo);
    removeDir(files);
  }
});
