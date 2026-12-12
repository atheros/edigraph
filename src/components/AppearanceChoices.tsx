import { useId } from 'react';
import { IconCheck } from '@tabler/icons-react';
import type { Appearance, Mode, Theme } from '../appearance.ts';
import { SegmentedControl, type Segment } from './SegmentedControl.tsx';

type Props = { appearance: Appearance; onChange: (appearance: Appearance) => void };

const themes: { id: Theme; name: string; chips: string[] }[] = [
  { id: 'darkroom', name: 'Darkroom', chips: ['#0f1013', '#2dd4cf', '#e8e9ec'] },
  { id: 'workshop', name: 'Workshop', chips: ['#f3efe6', '#ff4f00', '#141414'] },
  { id: 'arcade', name: 'Arcade', chips: ['#211a3d', '#3ef0d0', '#ff4fa3'] },
];
const modes: Segment<Mode>[] = [{ id: 'system', label: 'System' }, { id: 'light', label: 'Light' }, { id: 'dark', label: 'Dark' }];

export function ThemeOptions({ appearance, onChange, label = 'Theme' }: Props & { label?: string }) {
  const id = useId();
  return <div className="settings-section">
    <h3 id={id}>{label}</h3>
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
  return <div className="settings-section">
    <h3>Color scheme</h3>
    <SegmentedControl label="Color scheme" segments={modes} value={appearance.mode}
      onChange={mode => onChange({ ...appearance, mode })} />
  </div>;
}
