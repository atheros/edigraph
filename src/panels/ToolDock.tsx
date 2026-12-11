import type { ComponentType, ReactNode } from 'react';
import {
  IconArrowsMove, IconBrush, IconBucketDroplet, IconColorPicker, IconCube, IconHammer, IconKey, IconLasso, IconMagnet,
  IconMarquee, IconPick, IconPointer,
} from '@tabler/icons-react';
import { Panel } from '../components/Panel.tsx';
import type { Tool } from '../core/model.ts';
import { Palette, type PaletteProps } from './Palette.tsx';

type ToolInfo = { id: Tool; label: string; Icon: ComponentType<{ size?: number; stroke?: number }>; key: string; description: string };

export const TOOLS: readonly ToolInfo[] = [
  { id: 'cursor', label: 'Cursor', Icon: IconPointer, key: 'V', description: 'leave the workspace in a neutral mode' },
  { id: 'move', label: 'Move', Icon: IconArrowsMove, key: 'M', description: 'drag selected voxels across the workspace' },
  { id: 'box-select', label: 'Box Select', Icon: IconMarquee, key: 'S', description: 'drag a rectangle to select voxels' },
  { id: 'lasso-select', label: 'Lasso', Icon: IconLasso, key: 'L', description: 'draw a freehand outline to select voxels' },
  { id: 'paint', label: 'Paint', Icon: IconBrush, key: 'B', description: 'recolor the voxel under the cursor' },
  { id: 'deposit', label: 'Deposit', Icon: IconCube, key: 'D', description: 'add a voxel on top' },
  { id: 'erase', label: 'Erase', Icon: IconHammer, key: 'E', description: 'remove one voxel' },
  { id: 'crush', label: 'Crush', Icon: IconPick, key: 'C', description: 'clear the whole column' },
  { id: 'fill', label: 'Fill', Icon: IconBucketDroplet, key: 'F', description: 'flood fill at the clicked height' },
  { id: 'pick', label: 'Pick', Icon: IconColorPicker, key: 'I', description: 'sample a voxel color' },
  { id: 'magnet', label: 'Magnet', Icon: IconMagnet, key: 'N', description: 'carve a magnet pocket under the base' },
  { id: 'keychain', label: 'Keychain', Icon: IconKey, key: 'K', description: 'attach a loop for a split ring' },
];

export function toolForKey(key: string): Tool | undefined {
  return TOOLS.find(tool => tool.key.toLowerCase() === key)?.id;
}

export function toolLabel(tool: Tool) {
  return TOOLS.find(info => info.id === tool)?.label ?? tool;
}

export function ToolDock({ tool, orbitTool, onTool, palette, options }: {
  tool: Tool; orbitTool: boolean; onTool: (tool: Tool) => void; palette: PaletteProps; options?: ReactNode;
}) {
  return <aside className="tool-dock" aria-label="Tools and palette">
    <Panel className="tools-panel" title="Tools">
      <div className="tool-grid">{TOOLS.map(({ id, label, Icon, key, description }) =>
        <button key={id} className="tool-tile" data-tool={id} data-tooltip={`${label} — ${description}`} aria-keyshortcuts={key}
          aria-pressed={id === tool && !orbitTool} onClick={() => onTool(id)}>
          <Icon size={22} stroke={1.75} /><span className="tool-label">{label}</span><kbd aria-hidden="true">{key}</kbd>
        </button>
      )}</div>
    </Panel>
    {options}
    <Palette {...palette} />
  </aside>;
}
