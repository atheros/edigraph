import { useLanguage } from '../i18n/LanguageProvider.tsx';
import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { IconPalette, IconServer, IconSettings, IconX } from '@tabler/icons-react';
import { LanguageOptions } from '../components/LanguageOptions.tsx';
import { ColorSchemeOptions, ThemeOptions } from '../components/AppearanceChoices.tsx';
import type { Appearance } from '../appearance.ts';
import type { DesktopMcpSettings } from '../useDesktopMcp.ts';
import { McpSettings } from './McpSettings.tsx';

const tabs = [
  { id: 'appearance', label: 'settings.appearance', Icon: IconPalette },
  { id: 'mcp', label: 'settings.mcp', Icon: IconServer },
] as const;
type SettingsTab = typeof tabs[number]['id'];

export function SettingsDialog({ appearance, onChange, mcp }: {
  appearance: Appearance; onChange: (appearance: Appearance) => void; mcp: DesktopMcpSettings;
}) {
  const { t } = useLanguage();
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [tab, setTab] = useState<SettingsTab>('appearance');

  function focusTab(next: SettingsTab) {
    dialog.current?.querySelector<HTMLButtonElement>(`[data-settings-tab="${next}"]`)?.focus();
  }

  function openSettings() {
    setTab('appearance');
    dialog.current?.showModal();
    focusTab('appearance');
  }

  function closeSettings() {
    dialog.current?.close();
    trigger.current?.focus();
  }

  function onTabKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const index = tabs.findIndex(item => item.id === tab);
    let nextIndex: number;
    switch (event.key) {
      case 'ArrowLeft': nextIndex = (index + tabs.length - 1) % tabs.length; break;
      case 'ArrowRight': nextIndex = (index + 1) % tabs.length; break;
      case 'Home': nextIndex = 0; break;
      case 'End': nextIndex = tabs.length - 1; break;
      default: return;
    }
    event.preventDefault();
    const next = tabs[nextIndex].id;
    setTab(next);
    focusTab(next);
  }

  return <>
    <button className="icon-button" type="button" ref={trigger} title={t('settings.title')} aria-label={t('settings.title')}
      aria-haspopup="dialog" onClick={openSettings}>
      <IconSettings size={19} aria-hidden="true" />
    </button>
    <dialog ref={dialog} className="popover settings-dialog" aria-labelledby={`${id}-title`}
      onKeyDown={event => event.stopPropagation()} onCancel={event => {
        event.preventDefault();
        closeSettings();
      }}>
      <header className="settings-heading">
        <h2 id={`${id}-title`}><IconSettings size={20} aria-hidden="true" />{t('settings.title')}</h2>
        <button type="button" className="settings-close" aria-label={t('settings.close')} onClick={closeSettings}>
          <IconX size={19} aria-hidden="true" />
        </button>
      </header>
      <div className="settings-tabs" role="tablist" aria-label={t('settings.sections')} onKeyDown={onTabKeyDown}>
        {tabs.map(({ id: value, label, Icon }) => {
          const selected = tab === value;
          const tabIndex = selected ? 0 : -1;
          return <button key={value} type="button" role="tab" id={`${id}-${value}-tab`} data-settings-tab={value}
            aria-selected={selected} aria-controls={`${id}-${value}-panel`} tabIndex={tabIndex} onClick={() => setTab(value)}>
            <Icon size={17} aria-hidden="true" />{t(label)}
          </button>;
        })}
      </div>
      <section className="settings-panel" role="tabpanel" id={`${id}-appearance-panel`}
        aria-labelledby={`${id}-appearance-tab`} hidden={tab !== 'appearance'}>
        <LanguageOptions />
        <ThemeOptions appearance={appearance} onChange={onChange} />
        <ColorSchemeOptions appearance={appearance} onChange={onChange} />
      </section>
      <section className="settings-panel" role="tabpanel" id={`${id}-mcp-panel`}
        aria-labelledby={`${id}-mcp-tab`} hidden={tab !== 'mcp'} tabIndex={0}>
        {tab === 'mcp' && <McpSettings {...mcp} />}
      </section>
    </dialog>
  </>;
}
