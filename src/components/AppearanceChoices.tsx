import { useLanguage } from '../i18n/LanguageProvider.tsx';
import { useId } from 'react';
import { IconCheck } from '@tabler/icons-react';
import type { Appearance, Mode, Theme } from '../appearance.ts';
import { SegmentedControl } from './SegmentedControl.tsx';

type Props = { appearance: Appearance; onChange: (appearance: Appearance) => void };

const themes: { id: Theme; name: string; chips: string[] }[] = [
  { id: 'darkroom', name: 'Darkroom', chips: ['#0f1013', '#2dd4cf', '#e8e9ec'] },
  { id: 'workshop', name: 'Workshop', chips: ['#f3efe6', '#ff4f00', '#141414'] },
  { id: 'arcade', name: 'Arcade', chips: ['#211a3d', '#3ef0d0', '#ff4fa3'] },
];
const modes = [{ id: 'system', label: 'settings.system' }, { id: 'light', label: 'settings.light' }, { id: 'dark', label: 'settings.dark' }] as const satisfies readonly { id: Mode; label: string }[];

export function ThemeOptions({ appearance, onChange, label }: Props & { label?: string }) {
  const { t } = useLanguage();
  const id = useId();
  return <div className="settings-section">
    <h3 id={id}>{label ?? t('settings.theme')}</h3>
    <div className="theme-options" role="group" aria-labelledby={id}>
      {themes.map(theme => {
        const selected = theme.id === appearance.theme;
        return <button key={theme.id} type="button" className="theme-option" aria-pressed={selected}
          onClick={() => onChange({ ...appearance, theme: theme.id })}>
          <span className="theme-chips" aria-hidden="true">
            {theme.chips.map(chip => <span key={chip} style={{ background: chip }} />)}
          </span>
          <span className="theme-option-label">
            <strong>{theme.name}</strong>
            {selected && <IconCheck size={16} aria-hidden="true" />}
          </span>
        </button>;
      })}
    </div>
  </div>;
}

export function ColorSchemeOptions({ appearance, onChange }: Props) {
  const { t } = useLanguage();
  return <div className="settings-section">
    <h3>{t('settings.colorScheme')}</h3>
    <SegmentedControl label={t('settings.colorScheme')} segments={modes.map(mode => ({ ...mode, label: t(mode.label) }))} value={appearance.mode}
      onChange={mode => onChange({ ...appearance, mode })} />
  </div>;
}
