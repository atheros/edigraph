import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from 'react';
import { saveLanguage, type Language } from './language.ts';
import { translators } from './translate.ts';

type LanguagePreference = typeof translators.en & { selectLanguage: (language: Language) => void };
const LanguageContext = createContext<LanguagePreference | null>(null);

export function LanguageProvider({ initialLanguage, children }: { initialLanguage: Language; children: ReactNode }) {
  const [language, setLanguage] = useState(initialLanguage);
  useLayoutEffect(() => { document.documentElement.lang = language; }, [language]);

  function selectLanguage(next: Language) {
    saveLanguage(next);
    setLanguage(next);
  }

  const preference = { ...translators[language], selectLanguage };
  return <LanguageContext.Provider value={preference}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  const preference = useContext(LanguageContext);
  if (!preference) throw new Error('LanguageProvider is required.');
  return preference;
}
