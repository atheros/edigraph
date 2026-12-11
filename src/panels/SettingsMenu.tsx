import { useRef, useState } from 'react';
import { IconSettings } from '@tabler/icons-react';
import { IconButton } from '../components/IconButton.tsx';
import { SegmentedControl, type Segment } from '../components/SegmentedControl.tsx';
import { useDismiss } from '../components/useDismiss.ts';
import type { Appearance, Mode, Theme } from '../appearance.ts';

const themes: { id: Theme; name: string; note: string; chips: string[] }[] = [
  { id: 'darkroom', name: 'Darkroom', note: 'Focused pro tool', chips: ['#0F1013', '#2DD4CF', '#E8E9EC'] },
  { id: 'workshop', name: 'Workshop', note: 'Blueprint spec sheet', chips: ['#F3EFE6', '#FF4F00', '#141414'] },
  { id: 'arcade', name: 'Arcade', note: 'Pixel OS', chips: ['#211A3D', '#3EF0D0', '#FF4FA3'] },
];
const modes: Segment<Mode>[] = [{ id: 'system', label: 'System' }, { id: 'light', label: 'Light' }, { id: 'dark', label: 'Dark' }];

export function SettingsMenu({ appearance, onChange }: { appearance: Appearance; onChange: (appearance: Appearance) => void }) {
  const [open, setOpen] = useState(false);
  const control = useRef<HTMLDivElement>(null);
  useDismiss(control, open, () => setOpen(false));

  let menu = null;
  if (open) {
    menu = <div className="popover settings-menu" role="dialog" aria-label="Appearance settings">
      <h2>Theme</h2>
      <div className="theme-options">{themes.map(theme =>
        <button key={theme.id} className="theme-option" aria-pressed={theme.id === appearance.theme}
          onClick={() => onChange({ ...appearance, theme: theme.id })}>
          <span className="theme-chips" aria-hidden="true">{theme.chips.map(chip => <span key={chip} style={{ background: chip }} />)}</span>
          <span className="theme-text"><strong>{theme.name}</strong><span>{theme.note}</span></span>
        </button>)}</div>
      <h2>Appearance</h2>
      <SegmentedControl label="Color scheme" segments={modes} value={appearance.mode}
        onChange={mode => onChange({ ...appearance, mode })} />
    </div>;
  }
  return <div className="menu-control" ref={control}>
    <IconButton label="Settings" active={open} onClick={() => setOpen(value => !value)}><IconSettings size={19} /></IconButton>
    {menu}
  </div>;
}
