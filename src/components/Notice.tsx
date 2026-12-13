import { useLanguage } from '../i18n/LanguageProvider.tsx';

export function Notice({ message, onDismiss }: { message: string; onDismiss: () => void }) {
  const { t } = useLanguage();
  if (!message) return null;
  return <div className="notice" role="status">{message}<button aria-label={t('common.dismissNotice')} onClick={onDismiss}>×</button></div>;
}
