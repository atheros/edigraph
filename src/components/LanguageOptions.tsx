import { useId } from 'react';
import { isLanguage, LANGUAGES } from '../i18n/language.ts';
import { useLanguage } from '../i18n/LanguageProvider.tsx';

export function LanguageOptions() {
  const { language, selectLanguage, t } = useLanguage();
  const id = useId();
  return <div className="settings-section">
    <h3><label htmlFor={id}>{t('settings.language')}</label></h3>
    <select id={id} className="language-select" value={language} onChange={event => {
      const next = event.currentTarget.value;
      if (isLanguage(next)) selectLanguage(next);
    }}>
      {Object.entries(LANGUAGES).map(([code, name]) => <option key={code} value={code} lang={code}>{name}</option>)}
    </select>
  </div>;
}
