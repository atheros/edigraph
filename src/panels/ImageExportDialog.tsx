import { useId, useLayoutEffect, useRef, useState } from 'react';
import { IconFileExport } from '@tabler/icons-react';
import {
  COLOR_MAP_FORMATS, HEIGHT_MAP_FORMATS, IMAGE_FORMATS, imageExportProblem, type DesktopImageFormat, type ImageMap, type ImageMapInfo,
} from '../exporters/image.ts';

export function ImageExportDialog({ map, inspect, onExport, onClose }: {
  map: ImageMap;
  inspect: () => { info: ImageMapInfo; indexed: boolean };
  onExport: (format: DesktopImageFormat) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [{ info, indexed }] = useState(inspect);
  const [format, setFormat] = useState<DesktopImageFormat>(() => {
    if (map === 'height-map') return 'gray16-png';
    return indexed ? 'indexed-png' : 'rgba-png';
  });
  useLayoutEffect(() => { dialog.current?.showModal(); }, []);

  const problem = imageExportProblem(info, format);
  let title = 'Export color map';
  let formats: readonly DesktopImageFormat[] = [...COLOR_MAP_FORMATS, 'color-jpeg'];
  let note = 'One pixel per column, using the top voxel’s color. Empty pixels are transparent.';
  if (map === 'height-map') {
    title = 'Export height map';
    formats = [...HEIGHT_MAP_FORMATS, 'height-jpeg'];
    note = 'One pixel per column, storing its height in voxels. Empty pixels are zero.';
  }
  if (format === 'color-jpeg') note = 'One pixel per column, using the top voxel’s color. JPEG is lossy and fills empty pixels with white.';
  if (format === 'height-jpeg') note = 'JPEG scales heights from black at zero to white at the tallest column. Compression can alter pixel values.';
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
        <label className="export-field">Format
          <select value={format} aria-describedby={description} onChange={event => {
            setFormat(event.currentTarget.value as DesktopImageFormat);
          }}>
            {formats.map(value => <option key={value} value={value}>{IMAGE_FORMATS[value].label}</option>)}
          </select>
        </label>
        <p className="export-setting-note" id={`${id}-note`}>{info.width} × {info.rows} pixels. {note}</p>
      </div>
      {problem && <p className="export-format-warning" id={`${id}-problem`} role="alert">{problem}</p>}
      <div className="export-dialog-actions">
        <button type="button" onClick={() => dialog.current?.close()}>Cancel</button>
        <button type="submit" disabled={Boolean(problem)}>Export</button>
      </div>
    </form>
  </dialog>;
}
