import { useLanguage } from '../i18n/LanguageProvider.tsx';
import { NumberField } from '../components/NumberField.tsx';
import { KeychainFields, MagnetFields } from '../components/PrintFeatureFields.tsx';
import { SegmentedControl, type Segment } from '../components/SegmentedControl.tsx';
import type { Profile } from '../core/model.ts';

export type ProfileChange = <K extends keyof Profile>(field: K, value: Profile[K]) => void;

export function ProfileForm({ profile, onChange }: { profile: Profile; onChange: ProfileChange }) {
  const { t } = useLanguage();
  const colorModes: Segment<Profile['colorMode']>[] = [{ id: 'indexed', label: t('profile.indexed') }, { id: 'rgb', label: 'RGB' }];
  let baseFields = null;
  let baseCorners = null;
  let radii = 2;
  if (profile.baseEnabled) {
    radii = 4;
    baseFields = <>
      <NumberField label={t('profile.baseThickness')} value={profile.baseThickness} min={0.01} onChange={value => onChange('baseThickness', value)} />
      <NumberField label={t('profile.baseOffset')} value={profile.baseOffset} onChange={value => onChange('baseOffset', value)} />
    </>;
    baseCorners = <>
      <NumberField label={t('profile.baseOuter')} value={profile.baseOuter} onChange={value => onChange('baseOuter', value)} />
      <NumberField label={t('profile.baseInner')} value={profile.baseInner} onChange={value => onChange('baseInner', value)} />
    </>;
  }
  return <div className="profile">
    <input aria-label={t('profile.name')} className="profile-name" value={profile.name} onChange={event => onChange('name', event.target.value)} />
    <NumberField label={t('profile.pitch')} value={profile.pitch} min={0.01} onChange={value => onChange('pitch', value)} />
    <NumberField label={t('profile.layerThickness')} value={profile.layer} min={0.01} onChange={value => onChange('layer', value)} />
    <label className="number-row"><span className="field-label">{t('common.base')}</span><input className="switch" type="checkbox" role="switch"
      data-off={t('profile.switchOff')} data-on={t('profile.switchOn')} checked={profile.baseEnabled}
      onChange={event => onChange('baseEnabled', event.target.checked)} /></label>
    {baseFields}
    <details className="profile-section"><summary><span>{t('profile.rounding')}</span><span className="summary-note">{t('profile.radii', { count: radii })}</span></summary>
      {baseCorners}
      <NumberField label={t('profile.reliefOuter')} value={profile.reliefOuter} onChange={value => onChange('reliefOuter', value)} />
      <NumberField label={t('profile.reliefInner')} value={profile.reliefInner} onChange={value => onChange('reliefInner', value)} />
    </details>
    <details className="profile-section">
      <summary>{t('profile.magnetDefaults')}</summary>
      <MagnetFields feature={profile.magnetDefaults} onChange={defaults => onChange('magnetDefaults', defaults)} />
    </details>
    <details className="profile-section">
      <summary>{t('profile.keychainDefaults')}</summary>
      <KeychainFields feature={profile.keychainDefaults} onChange={defaults => onChange('keychainDefaults', defaults)} />
    </details>
    <div className="number-row"><span className="field-label">{t('profile.colorMode')}</span>
      <SegmentedControl className="color-modes" label={t('profile.colorMode')} segments={colorModes} value={profile.colorMode}
        onChange={mode => onChange('colorMode', mode)} /></div>
  </div>;
}
