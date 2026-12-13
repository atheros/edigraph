import { useState } from 'react';
import { IconCopy } from '@tabler/icons-react';
import type { DesktopMcpSettings } from '../useDesktopMcp.ts';

export function McpSettings({
  available, enabled, authorizationRequired, running, endpoint, token, error, busy, setEnabled, setAuthorizationRequired,
}: DesktopMcpSettings) {
  const [copyStatus, setCopyStatus] = useState('');

  async function copy(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopyStatus(`${label} copied.`);
    } catch {
      setCopyStatus(`Could not copy the ${label.toLowerCase()}.`);
    }
  }

  if (!available) return <p className="mcp-unavailable">The HTTP MCP server is available in the Edigraph desktop app.</p>;

  let state = 'Off';
  if (busy) state = 'Updating…';
  else if (running) state = 'Listening';
  else if (enabled) state = 'Stopped';

  return <>
    <div className="settings-section">
      <label className="mcp-toggle">
        <input type="checkbox" role="switch" aria-label="Enable local HTTP server" checked={enabled} disabled={busy} onChange={event => {
          setCopyStatus('');
          setEnabled(event.target.checked);
        }} />
        <strong>Enable local HTTP server</strong>
        <span className="mcp-state" role="status">{state}</span>
      </label>
      <p>Local MCP clients can edit the open project and load, save, preview, and export files.</p>
      <label className="mcp-toggle">
        <input type="checkbox" role="switch" checked={authorizationRequired} disabled={busy} onChange={event => {
          setCopyStatus('');
          setAuthorizationRequired(event.target.checked);
        }} />
        <strong>Require authorization</strong>
      </label>
      {error && <p role="alert">{error}</p>}
      {enabled && !running && !busy && <button className="settings-copy mcp-retry" type="button" onClick={() => setEnabled(true)}>
        Retry starting server
      </button>}
    </div>
    {running && <div className="settings-section">
      <h3>Streamable HTTP endpoint</h3>
      <div className="settings-command">
        <code>{endpoint}</code>
        <button type="button" aria-label="Copy endpoint URL" className="settings-copy" onClick={() => void copy(endpoint, 'URL')}>
          <IconCopy size={16} aria-hidden="true" />Copy URL
        </button>
      </div>
      {authorizationRequired && token && <div className="mcp-auth">
        <p>Set the <code>Authorization</code> header to the copied value.</p>
        <button type="button" className="settings-copy" onClick={() => void copy(`Bearer ${token}`, 'Authorization header')}>
          <IconCopy size={16} aria-hidden="true" />Copy header
        </button>
      </div>}
      <p className="settings-copy-status" role="status">{copyStatus}</p>
    </div>}
  </>;
}
