import { useLanguage } from '../i18n/LanguageProvider.tsx';
import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { IconClock, IconFile, IconFilePlus, IconFolderOpen, IconLayoutGrid, IconX } from '@tabler/icons-react';
import { blankProject, exampleProjects } from '../core/example-projects.ts';
import type { Project } from '../core/model.ts';
import { projectThumbnail } from '../projectThumbnail.ts';
import type { RecentProject } from '../recentProjects.ts';
import { ProjectDialog } from '../components/ProjectDialog.tsx';

const tabs = [
  { id: 'recent', label: 'picker.recent', Icon: IconClock },
  { id: 'examples', label: 'picker.examples', Icon: IconLayoutGrid },
] as const;
type PickerTab = typeof tabs[number]['id'];

let examples: (ReturnType<typeof exampleProjects>[number] & { thumbnail?: string })[] | undefined;
function exampleTiles() {
  examples ??= exampleProjects().map(example => ({ ...example, thumbnail: projectThumbnail(example.project.cells) }));
  return examples;
}

function ModelTile({ title, detail, thumbnail, fresh, busy, onClick }: {
  title: string; detail: string; thumbnail?: string; fresh?: boolean; busy: boolean; onClick: () => void;
}) {
  let artwork = <IconFile size={34} stroke={1.4} />;
  if (fresh) artwork = <span className="model-tile-placeholder"><IconFilePlus size={27} stroke={1.5} /></span>;
  if (thumbnail) artwork = <img src={thumbnail} alt="" draggable={false} />;
  let className = 'model-tile';
  if (fresh) className += ' model-tile-fresh';
  return <button type="button" className={className} disabled={busy} onClick={onClick} aria-label={title} title={title}>
    <span className="model-tile-art" aria-hidden="true">{artwork}</span>
    <span className="model-tile-caption">
      <strong>{title}</strong>
      <span>{detail}</span>
    </span>
  </button>;
}

export function ModelPicker({ recent, busy, error, onChoose, onRecent, onBrowse, onDismiss }: {
  recent: RecentProject[]; busy: boolean; error: string; onChoose: (project: Project) => void;
  onRecent: (entry: RecentProject) => void; onBrowse: () => void; onDismiss?: () => void;
}) {
  const { t } = useLanguage();
  const id = useId();
  const [tab, setTab] = useState<PickerTab>(() => recent.length ? 'recent' : 'examples');
  const tablist = useRef<HTMLDivElement>(null);

  function startFresh() {
    const project = blankProject();
    onChoose({ ...project, name: t('project.untitled'), profile: { ...project.profile, name: t('profile.defaultName') } });
  }

  function onTabKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    let next: PickerTab;
    switch (event.key) {
      case 'ArrowLeft':
      case 'ArrowRight': next = tab === 'recent' ? 'examples' : 'recent'; break;
      case 'Home': next = 'recent'; break;
      case 'End': next = 'examples'; break;
      default: return;
    }
    event.preventDefault();
    setTab(next);
    tablist.current?.querySelector<HTMLButtonElement>(`[data-model-tab="${next}"]`)?.focus();
  }

  let close = null;
  let dismiss: (() => void) | undefined;
  if (!busy) dismiss = onDismiss;
  if (onDismiss) close = <button type="button" className="settings-close" aria-label={t('picker.close')}
    disabled={busy} onClick={onDismiss}><IconX size={20} aria-hidden="true" /></button>;
  let tiles;
  if (tab === 'recent') {
    tiles = recent.map(entry => <ModelTile key={entry.id} title={entry.name} detail={entry.filename}
      thumbnail={entry.thumbnail} busy={busy} onClick={() => onRecent(entry)} />);
  } else {
    tiles = exampleTiles().map(({ id, project, thumbnail }) => {
      const title = t(`example.${id}.title`);
      return <ModelTile key={id} title={title} detail={t(`example.${id}.description`)} thumbnail={thumbnail}
        busy={busy} onClick={() => onChoose({ ...project, name: title })} />;
    });
  }

  return <ProjectDialog className="model-picker" title={id} description={`${id}-description`}
    onDismiss={dismiss}>
    <header className="project-dialog-heading model-picker-heading">
      <div>
        <h2 id={id} tabIndex={-1} data-dialog-focus>{t('picker.title')}</h2>
        <p id={`${id}-description`}>{t('picker.description')}</p>
      </div>
      {close}
    </header>
    <div ref={tablist} className="settings-tabs model-picker-tabs" role="tablist" aria-label={t('picker.sources')}
      onKeyDown={onTabKeyDown}>
      {tabs.map(({ id: value, label, Icon }) => {
        const selected = tab === value;
        const tabIndex = selected ? 0 : -1;
        return <button key={value} type="button" role="tab" id={`${id}-${value}-tab`} data-model-tab={value}
          aria-selected={selected} aria-controls={`${id}-${value}-panel`} tabIndex={tabIndex} onClick={() => setTab(value)}>
          <Icon size={16} aria-hidden="true" />{t(label)}
        </button>;
      })}
    </div>
    {tabs.map(({ id: value }) => {
      const active = tab === value;
      return <section key={value} className="model-picker-files" role="tabpanel" hidden={!active}
        id={`${id}-${value}-panel`} aria-labelledby={`${id}-${value}-tab`}>
        {active && <>
          <div className="model-tiles">
            <ModelTile title={t('picker.fresh')} detail={t('picker.empty')} fresh busy={busy} onClick={startFresh} />
            {tiles}
          </div>
          {tab === 'recent' && !recent.length && <p className="model-picker-empty">{t('picker.noRecent')}</p>}
        </>}
      </section>;
    })}
    <footer className="project-dialog-footer model-picker-footer">
      <p role="status" title={error}>{error}</p>
      <button type="button" className="project-button" onClick={onBrowse} disabled={busy}>
        <IconFolderOpen size={17} aria-hidden="true" /> {t('project.open')}
      </button>
    </footer>
  </ProjectDialog>;
}
