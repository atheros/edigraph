import { useLanguage } from '../i18n/LanguageProvider.tsx';
import { useState } from 'react';
import { IconCopy } from '@tabler/icons-react';
import type { SimpleMessageKey } from '../i18n/translate.ts';
import type { DesktopMcpSettings } from '../useDesktopMcp.ts';

export function McpSettings({
  available, enabled, authorizationRequired, running, endpoint, token, error, busy, setEnabled, setAuthorizationRequired,
}: DesktopMcpSettings) {
  const { t } = useLanguage();
  const [copyStatus, setCopyStatus] = useState<SimpleMessageKey>();

  async function copy(value: string, target: 'url' | 'header') {
    try {
      await navigator.clipboard.writeText(value);
      setCopyStatus(target === 'url' ? 'mcp.urlCopied' : 'mcp.headerCopied');
    } catch {
      setCopyStatus(target === 'url' ? 'mcp.urlCopyError' : 'mcp.headerCopyError');
    }
  }

  if (!available) return <p className="mcp-unavailable">{t('mcp.unavailable')}</p>;

  let state = t('common.off');
  if (busy) state = t('mcp.updating');
  else if (running) state = t('mcp.listening');
  else if (enabled) state = t('mcp.stopped');

  return <>
    <div className="settings-section">
      <label className="mcp-toggle">
        <input type="checkbox" role="switch" aria-label={t('mcp.enable')} checked={enabled} disabled={busy} onChange={event => {
          setCopyStatus(undefined);
          setEnabled(event.target.checked);
        }} />
        <strong>{t('mcp.enable')}</strong>
        <span className="mcp-state" role="status">{state}</span>
      </label>
      <p>{t('mcp.clients')}</p>
      <label className="mcp-toggle">
        <input type="checkbox" role="switch" checked={authorizationRequired} disabled={busy} onChange={event => {
          setCopyStatus(undefined);
          setAuthorizationRequired(event.target.checked);
        }} />
        <strong>{t('mcp.requireAuthorization')}</strong>
      </label>
      {error && <p role="alert">{error}</p>}
      {enabled && !running && !busy && <button className="settings-copy mcp-retry" type="button" onClick={() => setEnabled(true)}>
        {t('mcp.retry')}
      </button>}
    </div>
    {running && <div className="settings-section">
      <h3>{t('mcp.endpoint')}</h3>
      <div className="settings-command">
        <code>{endpoint}</code>
        <button type="button" aria-label={t('mcp.copyEndpoint')} className="settings-copy" onClick={() => void copy(endpoint, 'url')}>
          <IconCopy size={16} aria-hidden="true" />{t('mcp.copyUrl')}
        </button>
      </div>
      {authorizationRequired && token && <div className="mcp-auth">
        <p>{t('mcp.authorizationHelp', { header: 'Authorization' })}</p>
        <button type="button" className="settings-copy" onClick={() => void copy(`Bearer ${token}`, 'header')}>
          <IconCopy size={16} aria-hidden="true" />{t('mcp.copyHeader')}
        </button>
      </div>}
      <p className="settings-copy-status" role="status">{copyStatus && t(copyStatus)}</p>
    </div>}
  </>;
}
