// Installing what the app depends on without leaving it (ADR 0042), with a script in place of
// Tailscale: no test installs anything. With EVIDENCES=1 it also takes the pictures.
import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { createSession, launch, makeRepo, removeDir, ROOT, tempDir } from './harness';

const PHASE = process.env.EVIDENCES_PHASE === 'antes' ? 'antes' : 'depois';

async function shot(page: Page, name: string) {
  if (process.env.EVIDENCES !== '1') return;
  const out = process.env.EVIDENCES_DIR || path.join(ROOT, 'evidences', 'images');
  fs.mkdirSync(path.join(out, 'instalar-pelo-app'), { recursive: true });
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(out, 'instalar-pelo-app', `${name}-${PHASE}.png`) });
}

async function openPhoneSettings(page: Page) {
  await page.keyboard.press('Control+,');
  const prefs = page.getByRole('dialog', { name: 'Preferências' });
  await prefs.getByRole('tab', { name: 'Celular' }).click();
  await prefs.getByTestId('remote-enabled').check();
  return prefs;
}

test('Tailscale is connected from the settings, and the phone gets a code to install it', async () => {
  const userData = tempDir('ac-e2e-instalar-');
  const { page, close } = await launch(userData, {
    AGENT_CONTROLLER_TEST_SETUP: path.join(ROOT, 'tests', 'fixtures', 'fake-tailscale.cjs'),
    FAKE_TAILSCALE: userData,
  });
  try {
    const prefs = await openPhoneSettings(page);
    await shot(page, '01-tailscale');
    if (PHASE === 'antes') return;
    // A computer that runs the tests may be in a network of its own already.
    test.skip(await prefs.getByTestId('remote-pair').isVisible(), 'Tailscale already here');
    const setup = prefs.getByTestId('setup-tailscale');
    await expect(prefs.getByRole('img', { name: /baixar o Tailscale/ })).toBeVisible();
    await setup.getByRole('button', { name: 'Instalar e conectar' }).click();
    await expect(setup).toContainText('Autorize no navegador');
    await expect(setup.getByRole('button', { name: 'Abrir a página de novo' })).toBeVisible();
    await shot(page, '02-autorizar');

    // Closing the settings does not lose it.
    await page.keyboard.press('Escape');
    await expect(prefs).toBeHidden();
    await page.keyboard.press('Control+,');
    await prefs.getByRole('tab', { name: 'Celular' }).click();
    await expect(setup).toContainText('Autorize no navegador');

    fs.writeFileSync(path.join(userData, 'tailscale-state'), 'Running');
    await expect(setup).toContainText('Conectado ao Tailscale');
    await shot(page, '03-conectado');
  } finally {
    await close();
    removeDir(userData);
  }
});

test('what cannot be installed says so and offers the site', async () => {
  const userData = tempDir('ac-e2e-instalar-');
  const { page, close } = await launch(userData);
  try {
    test.skip(PHASE === 'antes', 'there was no such button');
    const prefs = await openPhoneSettings(page);
    test.skip(await prefs.getByTestId('remote-pair').isVisible(), 'Tailscale already here');
    const setup = prefs.getByTestId('setup-tailscale');
    await setup.getByRole('button', { name: 'Instalar e conectar' }).click();
    await expect(setup.getByRole('alert')).toContainText('Não foi possível conectar o Tailscale');
    await expect(setup.getByRole('button', { name: 'Baixar do site' })).toBeVisible();
  } finally {
    await close();
    removeDir(userData);
  }
});

test('without git, the changes offer to install it', async () => {
  // On Linux git shares its folder with everything else, and cannot be taken from the PATH.
  test.skip(process.platform !== 'win32', 'only Windows keeps git in a folder of its own');
  const userData = tempDir('ac-e2e-instalar-');
  const repo = makeRepo();
  const root = process.env.SystemRoot ?? 'C:\\Windows';
  const name = Object.keys(process.env).find((key) => key.toUpperCase() === 'PATH') ?? 'PATH';
  const { page, close } = await launch(userData, { [name]: path.join(root, 'System32') });
  try {
    await createSession(page, 'Loja', repo);
    await page.locator('.session-header button[title^="Ver mudanças"]').click();
    await expect(page.getByText('O git não está instalado')).toBeVisible();
    await shot(page, '04-git');
    if (PHASE === 'antes') return;
    await page.getByTestId('setup-git').getByRole('button', { name: 'Instalar o git' }).click();
    await expect(page.getByRole('alert')).toContainText('Não foi possível instalar o git');
  } finally {
    await close();
    removeDir(userData);
    removeDir(repo);
  }
});
