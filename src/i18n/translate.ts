import { formatTemplate, type Diagnostic, type TemplateArgs } from '../core/diagnostics.ts';
import type { Language } from './language.ts';
import { en } from './en.ts';
import { pl } from './pl.ts';

export type MessageKey = keyof typeof en;
export type TranslateArgs<Key extends MessageKey> = TemplateArgs<typeof en[Key]>;
export type SimpleMessageKey = { [Key in MessageKey]: TranslateArgs<Key> extends [] ? Key : never }[MessageKey];
export type Translate = <Key extends MessageKey>(key: Key, ...args: TranslateArgs<Key>) => string;

const catalogs = { en, pl } satisfies Record<Language, Record<MessageKey, string>>;

function createTranslator(language: Language) {
  const catalog = catalogs[language];
  const pluralRules = new Intl.PluralRules(language);
  const numberFormat = new Intl.NumberFormat(language, { maximumFractionDigits: 2 });
  const decimalSeparator = numberFormat.formatToParts(1.1).find(part => part.type === 'decimal')?.value ?? '.';
  const listFormat = new Intl.ListFormat(language);
  const t: Translate = (key, ...[params]) => formatTemplate(catalog[key], params, numberFormat.format);
  return {
    language, t, decimalSeparator,
    diagnostic: ({ key, values }: Diagnostic) => formatTemplate(catalog[key], values, numberFormat.format),
    plural: (count: number) => pluralRules.select(count),
    number: numberFormat.format,
    list: (values: string[]) => listFormat.format(values),
  };
}

export const translators = { en: createTranslator('en'), pl: createTranslator('pl') } satisfies Record<Language, ReturnType<typeof createTranslator>>;
