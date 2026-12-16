import { IconChevronDown, IconDeviceFloppy } from '@tabler/icons-react';
import { useEffect, useRef, useState } from 'react';
import { IconButton } from '../components/IconButton.tsx';
import { useDismiss } from '../components/useDismiss.ts';
import { useLanguage } from '../i18n/LanguageProvider.tsx';

const stateLabels = {
  saved: 'project.saved', edited: 'project.edited', unsaved: 'project.noFile',
  downloaded: 'project.downloadConfirm',
  saving: 'project.saving', failed: 'project.failed', recovered: 'project.recovered',
} as const;
export type SaveState = keyof typeof stateLabels;

export function SaveIndicator({ state, path }: { state: SaveState; path?: string }) {
  const { t } = useLanguage();
  const label = t(stateLabels[state]);
  let title = label;
  if (path) title += ' · ' + path;
  return <span className={`save-state ${state}`} role="status" title={title} aria-label={label}>
    <span className="save-dot" aria-hidden="true" /><span className="save-label">{label}</span>
  </span>;
}

export function SaveMenu({ busy, onSave }: { busy: boolean; onSave: (saveAs: boolean) => void }) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const control = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const first = useRef<HTMLButtonElement>(null);
  const last = useRef<HTMLButtonElement>(null);
  const modifier = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl';
  useDismiss(control, open, () => setOpen(false));
  useEffect(() => { if (open) first.current?.focus(); }, [open]);
  useEffect(() => { if (busy) setOpen(false); }, [busy]);
  function save(as: boolean) {
    if (open) trigger.current?.focus();
    setOpen(false);
    onSave(as);
  }
  let menu = null;
  if (open) {
    menu = <div role="menu" className="popover save-menu" aria-label={t('project.saveOptions')}
      onKeyDown={event => {
        if (event.key === 'Escape') trigger.current?.focus();
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          if (event.target === first.current) last.current?.focus();
          else first.current?.focus();
        }
      }}>
      <button ref={first} role="menuitem" onClick={() => save(false)}>{t('common.save')}<kbd>{modifier}+S</kbd></button>
      <button ref={last} role="menuitem" onClick={() => save(true)}>{t('project.saveAs')}<kbd>{modifier}+Shift+S</kbd></button>
    </div>;
  }
  return <div className="menu-control save-control" ref={control}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}>
    <IconButton label={t('project.saveShortcut', { modifier })} disabled={busy} onClick={() => save(false)}><IconDeviceFloppy size={18} /></IconButton>
    <button className="icon-button save-trigger" ref={trigger} disabled={busy} aria-haspopup="menu" aria-expanded={open}
      title={t('project.saveOptions')} aria-label={t('project.saveOptions')} onClick={() => setOpen(value => !value)}
      onKeyDown={event => { if (event.key === 'ArrowDown') { event.preventDefault(); setOpen(true); } }}>
      <IconChevronDown size={14} />
    </button>
    {menu}
  </div>;
}
