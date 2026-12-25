/** App colours chosen in Settings (spec UC-04). Values live in `app/globals.css` under `[data-theme]`. */
export const THEMES = ['paper', 'moss', 'night'] as const;
export type Theme = (typeof THEMES)[number];

export const THEME_COOKIE = 'mylog_theme';

/** Unknown or missing values (older backends, edited cookies) read as the default. */
export function toTheme(value: string | null | undefined): Theme {
  return THEMES.find((theme) => theme === value) ?? 'paper';
}

/** The cookie only lets the server paint the first frame in the right colours; the profile stays the source. */
export function applyTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
  document.cookie = `${THEME_COOKIE}=${theme}; Path=/; Max-Age=31536000; SameSite=Lax`;
}
