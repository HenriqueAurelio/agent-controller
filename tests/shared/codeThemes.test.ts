import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { BUILTIN_CODE_THEMES, sanitizeCodeThemeId } from '@shared/codeThemes';
import { sanitizePreferences } from '@shared/prefs';

const ROOT = path.resolve(__dirname, '../..');

describe('temas de cores do código', () => {
  it('cada tema embutido existe no pacote de temas e tem o tipo que a lista diz', async () => {
    for (const theme of BUILTIN_CODE_THEMES) {
      const id =
        theme.id === 'app-dark' ? 'dark-plus' : theme.id === 'app-light' ? 'light-plus' : theme.id;
      const file = path.join(ROOT, 'node_modules/@shikijs/themes/dist', `${id}.mjs`);
      expect(fs.existsSync(file), id).toBe(true);
      const loaded = (await import(`@shikijs/themes/${id}`)) as { default: { type?: string } };
      expect(loaded.default.type, id).toBe(theme.kind);
    }
  });

  it('a preferência aceita tema embutido; o resto, inclusive um importado de antes, volta ao do app', () => {
    expect(sanitizeCodeThemeId('monokai', 'dark')).toBe('monokai');
    expect(sanitizeCodeThemeId('custom-meu-tema', 'dark')).toBe('app-dark');
    expect(sanitizeCodeThemeId('inexistente', 'dark')).toBe('app-dark');
    expect(sanitizeCodeThemeId(42, 'light')).toBe('app-light');
    const prefs = sanitizePreferences({ codeThemeDark: 'nord', codeThemeLight: 'x' });
    expect([prefs.codeThemeDark, prefs.codeThemeLight]).toEqual(['nord', 'app-light']);
    expect(sanitizePreferences(undefined).codeThemeDark).toBe('app-dark');
  });
});
