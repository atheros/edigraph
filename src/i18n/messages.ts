import { DiagnosticError, type Diagnostic } from '../core/diagnostics.ts';
import type { translators, MessageKey, TranslateArgs } from './translate.ts';

type Translations = typeof translators.en;
export type UiMessage = Diagnostic | { format: (translations: Translations) => string };

export function message<Key extends MessageKey>(key: Key, ...args: TranslateArgs<Key>): UiMessage {
  return { format: ({ t }) => t(key, ...args) };
}

export function renderMessage(value: UiMessage | undefined, translations: Translations): string {
  if (!value) return '';
  if ('key' in value) return translations.diagnostic(value);
  return value.format(translations);
}

export function describeError(fallback: UiMessage, error: unknown): UiMessage {
  if (error instanceof DiagnosticError) return error.diagnostic;
  const details = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  if (!details) return fallback;
  return { format: translations => translations.t('app.errorDetails', { message: renderMessage(fallback, translations), details }) };
}
