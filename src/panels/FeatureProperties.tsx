import { IconTrash } from '@tabler/icons-react';
import { IconButton } from '../components/IconButton.tsx';
import { Panel } from '../components/Panel.tsx';
import { KeychainFields, MagnetFields } from '../components/PrintFeatureFields.tsx';
import type { CenterAxis, PrintFeature } from '../core/features.ts';
import { useLanguage } from '../i18n/LanguageProvider.tsx';

export function FeatureProperties({ feature, index, canCenter, onChange, onDelete, onCenter, onPreview }: {
  feature: PrintFeature; index: number; canCenter: boolean;
  onChange: (feature: PrintFeature) => void; onDelete: () => void;
  onCenter: (axis: CenterAxis) => void; onPreview: (feature?: PrintFeature) => void;
}) {
  const { t } = useLanguage();
  const { id, x, y, ...settings } = feature;
  const anchor = { id, x, y };
  let fields;
  let deleteLabel;
  let title;
  let centerBoth = null;
  if (settings.kind === 'magnet') {
    fields = <MagnetFields feature={settings} onChange={next => onChange({ ...anchor, ...next })} />;
    title = t('feature.magnetProperties', { index });
    deleteLabel = t('feature.deleteMagnet');
    centerBoth = <button type="button" onClick={() => onCenter('both')}>{t('feature.centerModel')}</button>;
  } else {
    fields = <KeychainFields feature={settings} onChange={next => onChange({ ...anchor, ...next })}
      onPreview={next => onPreview(next && { ...anchor, ...next })} />;
    title = t('feature.loopProperties', { index });
    deleteLabel = t('feature.deleteLoop');
  }
  return <Panel className="profile-panel feature-properties" title={title}
    actions={<IconButton label={deleteLabel} onClick={onDelete}><IconTrash size={16} /></IconButton>}>
    <div className="profile">
      {fields}
      {canCenter && <div className="feature-centering" role="group" aria-label={t('feature.center')}>
        {centerBoth}
        <button type="button" onClick={() => onCenter('x')}>{t('feature.centerX')}</button>
        <button type="button" onClick={() => onCenter('y')}>{t('feature.centerY')}</button>
      </div>}
    </div>
  </Panel>;
}
