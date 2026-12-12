import { useId, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { IconFileExport, IconZoomScan } from '@tabler/icons-react';
import type { PrintMesh } from '../core/print.ts';
import { createCaptureView, MAX_PREVIEW_PIXELS, MAX_PREVIEW_SIDE, type PreviewImageFormat } from '../exporters/preview.ts';

export function PreviewExportDialog({ mesh, printError, onExport, onClose }: {
  mesh?: PrintMesh;
  printError?: string;
  onExport: (blob: Blob) => Promise<boolean>;
  onClose: () => void;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const guide = useRef<HTMLDivElement>(null);
  const view = useRef<ReturnType<typeof createCaptureView> | undefined>(undefined);
  const [{ width, height, aspect }, setResolution] = useState({ width: '1600', height: '1200', aspect: 4 / 3 });
  const [format, setFormat] = useState<PreviewImageFormat>('image/png');
  const [maxSide, setMaxSide] = useState<number>();
  const [viewError, setViewError] = useState('');
  const [exportError, setExportError] = useState('');
  const [busy, setBusy] = useState(false);

  useLayoutEffect(() => { dialog.current?.showModal(); }, []);
  useLayoutEffect(() => {
    setMaxSide(undefined);
    setViewError('');
    if (!mesh || !canvas.current || !guide.current) return;
    try {
      const captureView = createCaptureView(canvas.current, guide.current, mesh, aspect);
      view.current = captureView;
      setMaxSide(captureView.maxSide);
      return () => { view.current = undefined; captureView.dispose(); };
    } catch (error) {
      setViewError(error instanceof Error ? error.message : 'Could not open the 3D preview.');
    }
  }, [mesh]);
  useLayoutEffect(() => { view.current?.setAspect(aspect); }, [aspect]);

  function changeDimension(field: 'width' | 'height', value: string) {
    setExportError('');
    setResolution(previous => {
      const next = { ...previous, [field]: value };
      if (validDimension(+next.width, MAX_PREVIEW_SIDE) && validDimension(+next.height, MAX_PREVIEW_SIDE)) {
        next.aspect = +next.width / +next.height;
      }
      return next;
    });
  }

  const limit = maxSide ?? MAX_PREVIEW_SIDE;
  let resolutionError = '';
  if (!validDimension(+width, limit) || !validDimension(+height, limit)) {
    resolutionError = `Enter a whole number from 1 to ${limit.toLocaleString()} for each dimension.`;
  } else if (+width * +height > MAX_PREVIEW_PIXELS) {
    resolutionError = 'Choose a resolution of 33.5 megapixels or less.';
  }
  const ready = Boolean(mesh && maxSide);
  const problem = resolutionError || exportError;
  const previewError = printError || viewError;
  const frameStyle = { '--capture-aspect': aspect } as CSSProperties;
  let stageMessage = null;
  if (previewError) stageMessage = <p className="export-format-warning capture-status" role="alert">{previewError}</p>;
  else if (!ready) stageMessage = <p className="capture-status" role="status">Building print geometry…</p>;
  let exportLabel = 'Export';
  if (busy) exportLabel = 'Exporting…';

  async function save() {
    if (!view.current || busy || resolutionError) return;
    setBusy(true);
    setExportError('');
    try {
      const blob = await view.current.capture(+width, +height, format);
      if (await onExport(blob)) dialog.current?.close();
    } catch (error) {
      setExportError(error instanceof Error ? error.message : 'Could not export the 3D preview.');
    } finally { setBusy(false); }
  }

  return <dialog ref={dialog} className="popover export-dialog preview-export-dialog" aria-labelledby={id} onClose={onClose}
    onCancel={event => { if (busy) event.preventDefault(); }} onKeyDown={event => event.stopPropagation()}>
    <form className="export-form" noValidate onSubmit={event => { event.preventDefault(); void save(); }}>
      <h2 id={id}><IconFileExport size={19} aria-hidden="true" />Export 3D preview</h2>
      <div>
        <div className="capture-stage" style={frameStyle}>
          <canvas ref={canvas} className="view-canvas capture-canvas" tabIndex={0} aria-hidden={!ready}
            aria-label="3D capture viewport" aria-describedby={`${id}-navigation`}
            aria-keyshortcuts="ArrowUp ArrowDown ArrowLeft ArrowRight" />
          <div ref={guide} className="capture-frame" aria-hidden="true" />
          {stageMessage}
        </div>
        <div className="capture-navigation">
          <p id={`${id}-navigation`}>The box shows the crop. Drag to rotate, right-drag to pan, scroll to zoom.</p>
          <button type="button" className="capture-fit" disabled={!ready || busy} onClick={() => view.current?.fit()}>
            <IconZoomScan size={16} aria-hidden="true" />Fit to frame
          </button>
        </div>
      </div>
      <div className="capture-settings">
        <label className="export-field">Format
          <select value={format} disabled={busy} onChange={event => {
            setExportError('');
            setFormat(event.currentTarget.value as PreviewImageFormat);
          }}>
            <option value="image/png">PNG</option><option value="image/jpeg">JPEG</option>
          </select>
        </label>
        <label className="export-field">Width (px)
          <input type="number" min="1" max={limit} value={width} disabled={busy} autoFocus
            onChange={event => changeDimension('width', event.currentTarget.value)} />
        </label>
        <label className="export-field">Height (px)
          <input type="number" min="1" max={limit} value={height} disabled={busy}
            onChange={event => changeDimension('height', event.currentTarget.value)} />
        </label>
      </div>
      {problem && <p className="export-format-warning" role="alert">{problem}</p>}
      <div className="export-dialog-actions">
        <button type="button" disabled={busy} onClick={() => dialog.current?.close()}>Cancel</button>
        <button type="submit" disabled={!ready || busy || Boolean(resolutionError)}>{exportLabel}</button>
      </div>
    </form>
  </dialog>;
}

function validDimension(value: number, max: number) {
  return Number.isInteger(value) && value >= 1 && value <= max;
}
