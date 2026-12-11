import { NumberField } from '../components/NumberField.tsx';
import { SegmentedControl, type Segment } from '../components/SegmentedControl.tsx';
import type { Profile } from '../core/model.ts';

export type ProfileChange = <K extends keyof Profile>(field: K, value: Profile[K]) => void;

const colorModes: Segment<Profile['colorMode']>[] = [{ id: 'indexed', label: 'Indexed' }, { id: 'rgb', label: 'RGB' }];

export function ProfileForm({ profile, onChange }: { profile: Profile; onChange: ProfileChange }) {
  let baseFields = null;
  let baseCorners = null;
  let radii = 2;
  if (profile.baseEnabled) {
    radii = 4;
    baseFields = <>
      <NumberField label="Base thickness" value={profile.baseThickness} min={0.01} onChange={value => onChange('baseThickness', value)} />
      <NumberField label="Base offset" value={profile.baseOffset} onChange={value => onChange('baseOffset', value)} />
    </>;
    baseCorners = <>
      <NumberField label="Base outer" value={profile.baseOuter} onChange={value => onChange('baseOuter', value)} />
      <NumberField label="Base inner" value={profile.baseInner} onChange={value => onChange('baseInner', value)} />
    </>;
  }
  return <div className="profile">
    <input aria-label="Profile name" className="profile-name" value={profile.name} onChange={event => onChange('name', event.target.value)} />
    <NumberField label="Pixel pitch" value={profile.pitch} min={0.01} onChange={value => onChange('pitch', value)} />
    <NumberField label="Layer thickness" value={profile.layer} min={0.01} onChange={value => onChange('layer', value)} />
    <label className="number-row"><span className="field-label">Base</span><input className="switch" type="checkbox" checked={profile.baseEnabled}
      onChange={event => onChange('baseEnabled', event.target.checked)} /></label>
    {baseFields}
    <details className="corner-rounding"><summary><span>Corner rounding</span><span className="summary-note">{radii} radii</span></summary>
      {baseCorners}
      <NumberField label="Relief outer" value={profile.reliefOuter} onChange={value => onChange('reliefOuter', value)} />
      <NumberField label="Relief inner" value={profile.reliefInner} onChange={value => onChange('reliefInner', value)} />
    </details>
    <div className="number-row"><span className="field-label">Color mode</span>
      <SegmentedControl className="color-modes" label="Color mode" segments={colorModes} value={profile.colorMode}
        onChange={mode => onChange('colorMode', mode)} /></div>
  </div>;
}
