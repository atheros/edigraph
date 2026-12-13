import { useLanguage } from '../i18n/LanguageProvider.tsx';
import { useEffect, useRef, useState } from 'react';
import { IconFileExport } from '@tabler/icons-react';
import type { SimpleMessageKey } from '../i18n/translate.ts';
import { useDismiss } from '../components/useDismiss.ts';
import type { PrintMesh } from '../core/print.ts';
import type { ExportFeatures, ExportOptions, ModelFormat } from '../exporters/export.ts';
import type { DesktopImageFormat, ImageMap, ImageMapInfo } from '../exporters/image.ts';
import { ExportDialog } from './ExportDialog.tsx';
import { ImageExportDialog } from './ImageExportDialog.tsx';
import { PreviewExportDialog } from './PreviewExportDialog.tsx';

type ExportTarget = ModelFormat | ImageMap | '3d-preview';
export type ExportMenuProps = {
  features: ExportFeatures;
  exporting: boolean;
  onExport: (options: ExportOptions | DesktopImageFormat) => void;
  previewMesh?: PrintMesh;
  previewError?: string;
  onExportPreview: (blob: Blob) => Promise<boolean>;
  inspectImage: () => { info: ImageMapInfo; indexed: boolean };
};

const formats: { id: ExportTarget; name: SimpleMessageKey; note: SimpleMessageKey }[] = [
  { id: '3mf', name: 'export.3mf', note: 'export.3mfNote' },
  { id: 'stl', name: 'export.stl', note: 'export.stlNote' },
  { id: '3d-preview', name: 'export.preview', note: 'export.previewNote' },
  { id: 'color-map', name: 'export.colorMap', note: 'export.colorMapNote' },
  { id: 'height-map', name: 'export.heightMap', note: 'export.heightMapNote' },
];

export function ExportMenu({ features, exporting, onExport, inspectImage, previewMesh, previewError, onExportPreview }: ExportMenuProps) {
  const { t } = useLanguage();
  const disabled = !features.model.voxels;
  const [open, setOpen] = useState(false);
  const [dialogFormat, setDialogFormat] = useState<ExportTarget>();
  const control = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const first = useRef<HTMLButtonElement>(null);
  useDismiss(control, open, () => setOpen(false));
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'e' && !disabled && !exporting && !dialogFormat) {
        event.preventDefault();
        setOpen(value => !value);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [disabled, exporting, dialogFormat]);
  useEffect(() => { if (open) first.current?.focus(); }, [open]);

  let label = t('common.export');
  if (exporting) label = t('export.busy');
  let menu = null;
  if (open) {
    menu = <div className="popover export-menu" role="menu">{formats.map((format, index) => {
      let ref = undefined;
      if (index === 0) ref = first;
      return <button key={format.id} ref={ref} role="menuitem" aria-haspopup="dialog"
        onClick={() => { setOpen(false); setDialogFormat(format.id); }}>
        <strong>{t(format.name)}</strong><span>{t(format.note)}</span></button>;
    })}</div>;
  }
  function closeDialog() {
    setDialogFormat(undefined);
    trigger.current?.focus();
  }
  let dialog = null;
  if (dialogFormat === 'color-map' || dialogFormat === 'height-map') {
    dialog = <ImageExportDialog map={dialogFormat} inspect={inspectImage} onExport={onExport} onClose={closeDialog} />;
  } else if (dialogFormat === '3d-preview') {
    dialog = <PreviewExportDialog mesh={previewMesh} printError={previewError} onExport={onExportPreview} onClose={closeDialog} />;
  } else if (dialogFormat) {
    dialog = <ExportDialog format={dialogFormat} features={features} onExport={onExport} onClose={closeDialog} />;
  }
  return <div className="menu-control export-control" ref={control}>
    <button ref={trigger} className="export-button" onClick={() => setOpen(value => !value)} disabled={disabled || exporting}
      aria-expanded={open} aria-haspopup="menu" title={t('export.shortcut')}>
      <IconFileExport size={17} /><span className="export-label">{label}</span><kbd>Ctrl E</kbd></button>
    {menu}
    {dialog}
  </div>;
}
