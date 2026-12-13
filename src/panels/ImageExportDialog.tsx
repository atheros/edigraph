import { useLanguage } from '../i18n/LanguageProvider.tsx';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { IconFileExport } from '@tabler/icons-react';
import {
  COLOR_MAP_FORMATS, HEIGHT_MAP_FORMATS, imageExportIssue, type DesktopImageFormat, type ImageMap, type ImageMapInfo,
} from '../exporters/image.ts';

export function ImageExportDialog({ map, inspect, onExport, onClose }: {
  map: ImageMap;
  inspect: () => { info: ImageMapInfo; indexed: boolean };
  onExport: (format: DesktopImageFormat) => void;
  onClose: () => void;
}) {
  const { t, diagnostic } = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [{ info, indexed }] = useState(inspect);
  const [format, setFormat] = useState<DesktopImageFormat>(() => {
    if (map === 'height-map') return 'gray16-png';
    return indexed ? 'indexed-png' : 'rgba-png';
  });
  useLayoutEffect(() => { dialog.current?.showModal(); }, []);

  const issue = imageExportIssue(info, format);
  const problem = issue ? diagnostic(issue) : undefined;
  let title = t('export.titleColorMap');
  let formats: readonly DesktopImageFormat[] = [...COLOR_MAP_FORMATS, 'color-jpeg'];
  let note = t('export.colorMapHelp');
  if (map === 'height-map') {
    title = t('export.titleHeightMap');
    formats = [...HEIGHT_MAP_FORMATS, 'height-jpeg'];
    note = t('export.heightMapHelp');
  }
  if (format === 'color-jpeg') note = t('export.colorJpegHelp');
  if (format === 'height-jpeg') note = t('export.heightJpegHelp');
  let description = `${id}-note`;
  if (problem) description += ` ${id}-problem`;

  return <dialog ref={dialog} className="popover export-dialog" aria-labelledby={id} onClose={onClose}
    onKeyDown={event => event.stopPropagation()}>
    <form className="export-form" onSubmit={event => {
      event.preventDefault();
      if (problem) return;
      onExport(format);
      dialog.current?.close();
    }}>
      <h2 id={id}><IconFileExport size={19} aria-hidden="true" />{title}</h2>
      <div>
        <label className="export-field">{t('export.format')}
          <select value={format} aria-describedby={description} onChange={event => {
            setFormat(event.currentTarget.value as DesktopImageFormat);
          }}>
            {formats.map(value => <option key={value} value={value}>{t(`imageFormat.${value}`)}</option>)}
          </select>
        </label>
        <p className="export-setting-note" id={`${id}-note`}>{t('export.pixelDimensions', { width: info.width, height: info.rows, note })}</p>
      </div>
      {problem && <p className="export-format-warning" id={`${id}-problem`} role="alert">{problem}</p>}
      <div className="export-dialog-actions">
        <button type="button" onClick={() => dialog.current?.close()}>{t('common.cancel')}</button>
        <button type="submit" disabled={Boolean(problem)}>{t('common.export')}</button>
      </div>
    </form>
  </dialog>;
}
