// The sessions on the phone (ADR 0039) and with the window closed (ADR 0038). The phone is another
// window of the same Electron with storage of its own, in the size of one. With EVIDENCES=1 it
// also takes the pictures; there is no "before": the app had no such screens.
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import {
  createSession,
  git,
  launch,
  makeRepo,
  removeDir,
  ROOT,
  runInTerminal,
  screenText,
  tempDir,
} from './harness';

const OUT = process.env.EVIDENCES_DIR || path.join(ROOT, 'evidences', 'images');
async function shot(page: Page, name: string) {
  if (process.env.EVIDENCES !== '1') return;
  const dir = path.join(OUT, 'celular');
  fs.mkdirSync(dir, { recursive: true });
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(dir, `${name}-depois.png`) });
}

const freePort = () =>
  new Promise<number>((resolve) => {
    const server = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = server.address() as net.AddressInfo;
      server.close(() => resolve(port));
    });
  });

async function openPhone(app: ElectronApplication, url: string): Promise<Page> {
  const opened = app.waitForEvent('window');
  await app.evaluate(({ BrowserWindow }, address) => {
    const phone = new BrowserWindow({
      width: 390,
      height: 800,
      useContentSize: true,
      webPreferences: { partition: 'phone', sandbox: true },
    });
    void phone.loadURL(address);
  }, url);
  return opened;
}

test('a phone pairs once, answers a session, goes on with the window closed, and is disconnected', async () => {
  test.setTimeout(180_000);
  const userData = tempDir('ac-e2e-celular-');
  const repo = makeRepo();
  const running = await launch(userData);
  const { page, app } = running;
  try {
    const id = await createSession(page, 'Loja', repo);
    fs.writeFileSync(path.join(repo, 'novo.txt'), 'linha nova\n');

    // Off until it is turned on; turning it on keeps the sessions going too.
    const port = await freePort();
    await page.evaluate(
      (p) =>
        window.api.invoke('prefs:set', {
          remote: { enabled: false, network: 'local', port: p, publicUrl: '' },
        }),
      port,
    );
    await expect(fetch(`http://127.0.0.1:${port}/`)).rejects.toThrow();
    await page.locator('button[title^="Preferências"]').click();
    const prefs = page.getByRole('dialog', { name: 'Preferências' });
    await prefs.getByRole('tab', { name: 'Celular' }).click();
    await prefs.getByTestId('remote-enabled').check();
    await expect(prefs.getByTestId('keep-running')).toBeChecked();
    await prefs.getByTestId('remote-pair').click();
    await expect(prefs.getByRole('img', { name: /Código QR/ })).toBeVisible();
    const url = await prefs.getByTestId('remote-url').inputValue();
    await shot(page, '01-conectar');

    const phone = await openPhone(app, url);
    await expect(phone.getByTestId('phone-session')).toContainText('Loja', { timeout: 20_000 });
    expect(phone.url()).not.toContain('pair');
    await expect(prefs.getByTestId('remote-device')).toHaveCount(1);
    await expect(prefs.getByTestId('remote-url')).toHaveCount(0);
    await shot(phone, '02-sessoes');

    // The text typed on the phone reaches the agent.
    await phone.getByTestId('phone-session').click();
    await phone.getByLabel('Escreva ao agente').fill('echo do-celular');
    await shot(phone, '03-responder');
    await phone.getByRole('button', { name: 'Enviar' }).click();
    await expect
      .poll(() => screenText(page, id), { timeout: 20_000 })
      .toMatch(/do-celular[^]*do-celular/);
    await expect(phone.getByLabel('Escreva ao agente')).toHaveValue('');

    await phone.getByRole('tab', { name: 'Mudanças' }).click();
    await expect(phone.locator('.changes')).toContainText('novo.txt');
    await expect(phone.locator('.changes .add').first()).toContainText('+1');
    await shot(phone, '04-mudancas');
    await phone.getByRole('tab', { name: 'Terminal' }).click();
    await expect(phone.locator('.screen pre')).toContainText('do-celular');
    await shot(phone, '05-terminal');

    await page.keyboard.press('Escape');

    // What the agent wrote in its conversation file shows as a chat.
    const at = new Date().toISOString();
    const transcript = path.join(userData, 'conversa.jsonl');
    fs.writeFileSync(
      transcript,
      [
        {
          type: 'user',
          timestamp: at,
          message: { content: 'O frete está errado para o Norte. Corrija.' },
        },
        {
          type: 'assistant',
          timestamp: at,
          message: {
            content: [
              { type: 'text', text: 'Vou olhar o cálculo e rodar os testes.' },
              { type: 'tool_use', name: 'Read', input: { file_path: 'src/frete.ts' } },
              { type: 'tool_use', name: 'Bash', input: { command: 'npm test' } },
              { type: 'text', text: 'Corrigido: a tabela do Norte usava o valor do Sul.' },
            ],
          },
        },
      ]
        .map((l) => JSON.stringify(l))
        .join('\n') + '\n',
    );
    const hook = path.join(ROOT, 'tests', 'fixtures', 'send-hook.cjs');
    await runInTerminal(page, id, `node "${hook}" Stop "${transcript}"`, 'hook Stop enviado');
    await phone.getByRole('tab', { name: 'Conversa' }).click();
    await expect(phone.locator('.message.agent').last()).toContainText('Corrigido', {
      timeout: 15_000,
    });
    await expect(phone.locator('.tools')).toContainText('2 passos do agente');
    await shot(phone, '06-conversa');

    // The window goes away, the agent does not: the phone still talks to it.
    const closed = page.waitForEvent('close');
    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()
        .find((w) => w.webContents.getURL().startsWith('file:'))!
        .close();
    });
    await closed;
    await phone.getByLabel('Escreva ao agente').fill('echo janela-fechada');
    await phone.getByRole('button', { name: 'Enviar' }).click();
    await phone.getByRole('tab', { name: 'Terminal' }).click();
    await expect(phone.locator('.screen pre')).toContainText(/janela-fechada[^]*janela-fechada/, {
      timeout: 20_000,
    });

    // A session started from the phone, in a folder the computer knows.
    await phone.getByRole('link', { name: 'Voltar' }).click();
    await phone.getByRole('link', { name: '+ Nova sessão' }).click();
    await phone.getByLabel('O que o agente deve fazer').fill('echo primeira-tarefa');
    await shot(phone, '07-nova-sessao');
    await phone.getByRole('button', { name: 'Criar e iniciar' }).click();
    await expect(phone.getByRole('tab', { name: 'Terminal' })).toBeVisible({ timeout: 20_000 });

    // Opening the app again brings the window, with the same sessions still running.
    const back = app.waitForEvent('window');
    await app.evaluate(({ app: electron }) => void electron.emit('second-instance'));
    const again = await back;
    await expect(again.locator('.session-item')).toHaveCount(2, { timeout: 20_000 });
    await expect.poll(() => screenText(again, id)).toContain('janela-fechada');

    await again.locator('button[title^="Preferências"]').click();
    const settings = again.getByRole('dialog', { name: 'Preferências' });
    await settings.getByRole('tab', { name: 'Celular' }).click();
    await settings.getByTestId('remote-device').getByRole('button').click();
    await expect(phone.getByText('Este celular não está conectado.')).toBeVisible({
      timeout: 15_000,
    });
    await settings.getByTestId('remote-enabled').uncheck();
    await expect
      .poll(() =>
        fetch(`http://127.0.0.1:${port}/`).then(
          () => 'on',
          () => 'off',
        ),
      )
      .toBe('off');
    expect(git(repo, 'status', '--porcelain')).toContain('novo.txt');
  } finally {
    await running.close();
    removeDir(userData);
    removeDir(repo);
  }
});
