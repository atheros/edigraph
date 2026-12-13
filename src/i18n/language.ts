export const LANGUAGES = { en: 'English', pl: 'Polski' } as const;
export type Language = keyof typeof LANGUAGES;

const STORAGE_KEY = 'edigraph.language';

export function isLanguage(value: string | null): value is Language {
  return value !== null && Object.hasOwn(LANGUAGES, value);
}

export function detectLanguage(preferredLanguages: readonly string[]): Language {
  for (const locale of preferredLanguages) {
    const language = locale.toLowerCase().split('-')[0];
    if (isLanguage(language)) return language;
  }
  return 'en';
}

export function loadLanguage(): Language {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (isLanguage(saved)) return saved;
  } catch { /* The browser may block access to preferences. */ }
  return detectLanguage(navigator.languages?.length ? navigator.languages : [navigator.language]);
}

export function saveLanguage(language: Language) {
  try { localStorage.setItem(STORAGE_KEY, language); } catch { /* Preferences are optional. */ }
}
