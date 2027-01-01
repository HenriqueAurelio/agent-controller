import { useMemo } from 'react';
import { BUILTIN_CODE_THEMES, type CodeThemeInfo } from '@shared/codeThemes';
import type { Translate } from '@shared/i18n';
import type { ThemeName } from '@shared/prefs';
import type { CodeThemeRequest } from './diffProtocol';
import { useAppState } from './store';

/** The themes the user can pick for one kind of app theme. */
export const themesOfKind = (kind: ThemeName) =>
  BUILTIN_CODE_THEMES.filter((theme) => theme.kind === kind);

export const codeThemeName = (t: Translate, theme: CodeThemeInfo): string =>
  theme.id === 'app-dark'
    ? t('codeTheme.app-dark')
    : theme.id === 'app-light'
      ? t('codeTheme.app-light')
      : theme.name;

/** The theme of the preferences for this kind of app theme, or `id` when given. */
export function useCodeTheme(kind: ThemeName, id?: string): CodeThemeRequest {
  const preferred = useAppState((s) =>
    kind === 'light' ? s.prefs.codeThemeLight : s.prefs.codeThemeDark,
  );
  const wanted = id ?? preferred;
  // The same object while nothing changes: the panel sends the file again when it changes.
  return useMemo(() => ({ id: wanted, kind }), [wanted, kind]);
}
