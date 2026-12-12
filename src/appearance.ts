export const THEMES = ['darkroom', 'workshop', 'arcade'] as const;
export const MODES = ['system', 'light', 'dark'] as const;
export type Theme = typeof THEMES[number];
export type Mode = typeof MODES[number];
export type Appearance = { theme: Theme; mode: Mode };

export const DEFAULT_APPEARANCE: Appearance = { theme: 'darkroom', mode: 'system' };
const STORAGE_KEY = 'edigraph.appearance';
const WELCOME_KEY = 'edigraph.welcomeCompleted';

export function hasCompletedWelcome(): boolean {
  try { return localStorage.getItem(WELCOME_KEY) === 'true'; }
  catch { return false; }
}

export function completeWelcome() {
  try { localStorage.setItem(WELCOME_KEY, 'true'); } catch { /* Preferences are optional. */ }
}

export function parseAppearance(raw: string | null): Appearance {
  try {
    const value = JSON.parse(raw ?? '') as Partial<Appearance>;
    return {
      theme: THEMES.includes(value.theme as Theme) ? value.theme as Theme : DEFAULT_APPEARANCE.theme,
      mode: MODES.includes(value.mode as Mode) ? value.mode as Mode : DEFAULT_APPEARANCE.mode,
    };
  } catch { return { ...DEFAULT_APPEARANCE }; }
}

export function loadAppearance(): Appearance {
  try { return parseAppearance(localStorage.getItem(STORAGE_KEY)); }
  catch { return { ...DEFAULT_APPEARANCE }; }
}

export function saveAppearance(appearance: Appearance) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(appearance)); } catch { /* Preferences are optional. */ }
}

export function systemDark() {
  return typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches;
}

export function resolveMode(mode: Mode, prefersDark: boolean): 'light' | 'dark' {
  return mode === 'system' ? (prefersDark ? 'dark' : 'light') : mode;
}

/** Writes the theme to the root element so stylesheets and the 3D views read the same tokens. */
export function applyAppearance(appearance: Appearance, prefersDark = systemDark()) {
  const root = document.documentElement;
  const resolved = resolveMode(appearance.mode, prefersDark);
  root.dataset.theme = appearance.theme;
  root.dataset.mode = resolved;
  root.style.colorScheme = resolved;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', getComputedStyle(root).getPropertyValue('--bg').trim());
  return `${appearance.theme}-${resolved}`;
}
