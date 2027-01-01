import type { ThemeName } from './prefs';

/** A color theme of the code in the changes panel, as the VS Code themes are written. */
export interface CodeThemeRule {
  scope?: string | string[];
  settings: { foreground?: string; background?: string; fontStyle?: string };
}

export interface CodeThemeData {
  name: string;
  type: ThemeName;
  colors: Record<string, string>;
  tokenColors: CodeThemeRule[];
}

export interface CodeThemeInfo {
  id: string;
  /** Proper name; the two themes of the app have none and are named by the interface. */
  name: string;
  kind: ThemeName;
}

/**
 * The themes that come with the app. The id is the one of the theme in `@shikijs/themes`
 * (MIT), except for the two of the app: the colors of Dark+ and Light+ over the background of
 * the app, so the panel does not look like a foreign window.
 */
export const BUILTIN_CODE_THEMES: readonly CodeThemeInfo[] = (
  [
    ['app-dark', '', 'dark'],
    ['dark-plus', 'Dark+', 'dark'],
    ['monokai', 'Monokai', 'dark'],
    ['one-dark-pro', 'One Dark Pro', 'dark'],
    ['dracula', 'Dracula', 'dark'],
    ['github-dark', 'GitHub Dark', 'dark'],
    ['github-dark-dimmed', 'GitHub Dark Dimmed', 'dark'],
    ['github-dark-high-contrast', 'GitHub Dark High Contrast', 'dark'],
    ['solarized-dark', 'Solarized Dark', 'dark'],
    ['nord', 'Nord', 'dark'],
    ['tokyo-night', 'Tokyo Night', 'dark'],
    ['catppuccin-mocha', 'Catppuccin Mocha', 'dark'],
    ['gruvbox-dark-medium', 'Gruvbox Dark', 'dark'],
    ['night-owl', 'Night Owl', 'dark'],
    ['material-theme-darker', 'Material Darker', 'dark'],
    ['ayu-dark', 'Ayu Dark', 'dark'],
    ['rose-pine', 'Rosé Pine', 'dark'],
    ['vitesse-dark', 'Vitesse Dark', 'dark'],
    ['kanagawa-wave', 'Kanagawa Wave', 'dark'],
    ['app-light', '', 'light'],
    ['light-plus', 'Light+', 'light'],
    ['github-light', 'GitHub Light', 'light'],
    ['github-light-high-contrast', 'GitHub Light High Contrast', 'light'],
    ['solarized-light', 'Solarized Light', 'light'],
    ['one-light', 'One Light', 'light'],
    ['catppuccin-latte', 'Catppuccin Latte', 'light'],
    ['gruvbox-light-medium', 'Gruvbox Light', 'light'],
    ['night-owl-light', 'Night Owl Light', 'light'],
    ['material-theme-lighter', 'Material Lighter', 'light'],
    ['ayu-light', 'Ayu Light', 'light'],
    ['rose-pine-dawn', 'Rosé Pine Dawn', 'light'],
    ['vitesse-light', 'Vitesse Light', 'light'],
    ['min-light', 'Min Light', 'light'],
  ] as const
).map(([id, name, kind]) => ({ id, name, kind }));

export const DEFAULT_CODE_THEME: Record<ThemeName, string> = {
  dark: 'app-dark',
  light: 'app-light',
};

export const isBuiltinCodeTheme = (id: string) => BUILTIN_CODE_THEMES.some((t) => t.id === id);

/** The theme kept in the preferences: a known one, or the default. */
export function sanitizeCodeThemeId(value: unknown, kind: ThemeName): string {
  return typeof value === 'string' && isBuiltinCodeTheme(value) ? value : DEFAULT_CODE_THEME[kind];
}
