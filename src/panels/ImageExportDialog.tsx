import { useId, useLayoutEffect, useRef, useState } from 'react';
import { IconFileExport } from '@tabler/icons-react';
import {
  COLOR_MAP_FORMATS, HEIGHT_MAP_FORMATS, IMAGE_FORMATS, imageExportProblem, type ImageFormat, type ImageMap, type ImageMapInfo,
} from '../exporters/image.ts';

export function ImageExportDialog({ map, inspect, onExport, onClose }: {
  map: ImageMap;
  inspect: () => { info: ImageMapInfo; indexed: boolean };
  onExport: (format: ImageFormat) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [{ info, indexed }] = useState(inspect);
  const [format, setFormat] = useState<ImageFormat>(() => {
    if (map === 'height-map') return 'gray16-png';
    return indexed ? 'indexed-png' : 'rgba-png';
  });
  useLayoutEffect(() => { dialog.current?.showModal(); }, []);

  const problem = imageExportProblem(info, format);
  let title = 'Export color map';
  let formats: readonly ImageFormat[] = COLOR_MAP_FORMATS;
  let note = 'One pixel per column, using the top voxel’s color. Empty pixels are transparent.';
  if (map === 'height-map') {
    title = 'Export height map';
    formats = HEIGHT_MAP_FORMATS;
    note = 'One pixel per column, storing its height in voxels. Empty pixels are zero.';
  }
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
            setFormat(event.currentTarget.value as ImageFormat);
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
