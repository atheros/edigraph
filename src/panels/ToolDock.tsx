import { useLanguage } from '../i18n/LanguageProvider.tsx';
import type { ComponentType, ReactNode } from 'react';
import {
  IconArrowsMove, IconBrush, IconBucketDroplet, IconColorPicker, IconCube, IconHammer, IconKey, IconLasso, IconMagnet,
  IconMarquee, IconPick, IconPointer,
} from '@tabler/icons-react';
import { Panel } from '../components/Panel.tsx';
import { isFeatureTool } from '../core/features.ts';
import type { Tool } from '../core/model.ts';
import { Palette, type PaletteProps } from './Palette.tsx';

type ToolInfo = { id: Tool; Icon: ComponentType<{ size?: number; stroke?: number }>; key: string };

export const TOOLS: readonly ToolInfo[] = [
  { id: 'cursor', Icon: IconPointer, key: 'V' },
  { id: 'move', Icon: IconArrowsMove, key: 'M' },
  { id: 'box-select', Icon: IconMarquee, key: 'S' },
  { id: 'lasso-select', Icon: IconLasso, key: 'L' },
  { id: 'paint', Icon: IconBrush, key: 'B' },
  { id: 'deposit', Icon: IconCube, key: 'D' },
  { id: 'erase', Icon: IconHammer, key: 'E' },
  { id: 'crush', Icon: IconPick, key: 'C' },
  { id: 'fill', Icon: IconBucketDroplet, key: 'F' },
  { id: 'pick', Icon: IconColorPicker, key: 'I' },
  { id: 'magnet', Icon: IconMagnet, key: 'N' },
  { id: 'keychain', Icon: IconKey, key: 'K' },
];

export function toolForKey(key: string): Tool | undefined {
  return TOOLS.find(tool => tool.key.toLowerCase() === key)?.id;
}

export function ToolDock({ tool, orbitTool, onTool, palette, options }: {
  tool: Tool; orbitTool: boolean; onTool: (tool: Tool) => void; palette: PaletteProps; options?: ReactNode;
}) {
  const { t } = useLanguage();
  return <aside className="tool-dock" aria-label={t('tools.andPalette')}>
    <Panel className="tools-panel" title={t('tools.title')}>
      <div className="tool-grid">{TOOLS.map(({ id, Icon, key }) => {
        const label = t(`tool.${id}`);
        let actionLabel = label;
        if (id === 'magnet') actionLabel = t('feature.addMagnet');
        if (id === 'keychain') actionLabel = t('feature.addLoop');
        const description = t(`toolDescription.${id}`);
        const tooltip = `${actionLabel} — ${description}`;
        let title;
        if (isFeatureTool(id) || id === 'cursor' || id === 'move') title = tooltip;
        return <button key={id} className="tool-tile" data-tool={id} data-tooltip={tooltip} title={title}
          aria-label={actionLabel} aria-keyshortcuts={key}
          aria-pressed={id === tool && !orbitTool} onClick={() => onTool(id)}>
          <Icon size={22} stroke={1.75} /><span className="tool-label">{label}</span><kbd aria-hidden="true">{key}</kbd>
        </button>;
      })}</div>
    </Panel>
    {options}
    <Palette {...palette} />
  </aside>;
}
