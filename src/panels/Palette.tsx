import { useId, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { IconArrowsLeftRight, IconPencil, IconPlus } from '@tabler/icons-react';
import { IconButton } from '../components/IconButton.tsx';
import { Panel } from '../components/Panel.tsx';
import type { Color, PaletteEntry, Profile } from '../core/model.ts';
import { useTheme } from '../ThemeContext.ts';

export type PaletteProps = {
  colorMode: Profile['colorMode'];
  palette: readonly PaletteEntry[];
  slots: [Color, Color];
  onSlot: (index: number, color: Color) => void;
  onSwap: () => void;
  onAddColor: (entry: PaletteEntry) => void;
  onEditColor: (from: Color, entry: PaletteEntry) => void;
  onDeleteColor: (color: Color) => void;
};

type PaletteActions = { onAdd: () => void; onEdit: (entry: PaletteEntry) => void };

/** Picks black or white ink for a swatch number, whichever has the higher WCAG contrast. */
export function readableInk(color: Color) {
  const [red, green, blue] = [1, 3, 5].map(start => {
    const channel = Number.parseInt(color.slice(start, start + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue > Math.sqrt(0.0525) - 0.05 ? '#000' : '#fff';
}

export const hexLabel = (color: Color) => color.slice(1).toUpperCase();

function slotsOf(color: Color, slots: [Color, Color]) {
  return [1, 2].filter(slot => slots[slot - 1] === color);
}

function swatchLabel(name: string, assigned: number[]) {
  let label = name;
  if (assigned.length) label += `, assigned to color ${assigned.join(' and ')}`;
  return `${label}. Left click: color 1, right click: color 2`;
}

/** One of the two active color slots. In RGB mode it opens a color picker. */
function ColorChip({ slot, color, name, rgb, onSlot, onEdit }: {
  slot: number; color: Color; name?: string; rgb: boolean; onSlot: PaletteProps['onSlot']; onEdit?: () => void;
}) {
  const style = { background: color, color: readableInk(color) };
  const mouse = slot === 1 ? 'left' : 'right';
  if (onEdit) {
    return <button className={`color-chip slot-${slot} color-chip-edit`} style={style} title={name}
      aria-label={`Edit ${name}`} aria-haspopup="dialog" onClick={onEdit}>
      {slot}<IconPencil className="color-chip-pencil" size={13} aria-hidden="true" />
    </button>;
  }
  if (!rgb) {
    return <span className={`color-chip slot-${slot}`} style={style} role="img" title={name}
      aria-label={`Color ${slot}, ${mouse} mouse: ${name ?? hexLabel(color)}`}>{slot}</span>;
  }
  return <label className={`color-chip slot-${slot}`} style={style} title={`Color ${slot} (${mouse} mouse)`}>{slot}
    <input type="color" aria-label={`Color ${slot}, ${mouse} mouse`} value={color}
      onChange={event => onSlot(slot - 1, event.target.value as Color)} /></label>;
}

function ColorPair({ slots, palette, rgb, onSlot, onEdit }: Pick<PaletteProps, 'slots' | 'palette' | 'onSlot'> & {
  rgb: boolean; onEdit: PaletteActions['onEdit'];
}) {
  const active = palette.find(entry => entry.color === slots[0]);
  let editActive;
  if (!rgb && active) editActive = () => onEdit(active);
  return <div className="color-pair">
    <ColorChip slot={2} color={slots[1]} name={palette.find(entry => entry.color === slots[1])?.name} rgb={rgb} onSlot={onSlot} />
    <ColorChip slot={1} color={slots[0]} name={active?.name} rgb={rgb} onSlot={onSlot} onEdit={editActive} />
  </div>;
}

function SwapButton({ onSwap }: { onSwap: () => void }) {
  return <button className="swap-button" title="Swap colors (X)" aria-label="Swap colors (X)" onClick={onSwap}>
    <IconArrowsLeftRight size={15} /></button>;
}

function AddColor({ onAdd, label }: { onAdd: () => void; label?: string }) {
  let text = null;
  if (label) text = <span className="swatch-row-name">{label}</span>;
  return <button className="swatch-add" title="Add palette color" aria-label="Add palette color" aria-haspopup="dialog"
    onClick={onAdd}><span className="swatch-add-box"><IconPlus size={13} /></span>{text}</button>;
}

function ColorDialog({ entry, palette, onSave, onDelete, onClose }: {
  entry?: PaletteEntry; palette: readonly PaletteEntry[]; onSave: (entry: PaletteEntry) => void;
  onDelete: PaletteProps['onDeleteColor']; onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [color, setColor] = useState<Color>(entry?.color ?? '#7c62df');
  const [name, setName] = useState(entry?.name ?? '');
  useLayoutEffect(() => { ref.current?.showModal(); }, []);
  const duplicate = palette.find(item => item.color === color && item.color !== entry?.color);
  let title = 'Add palette color';
  let submit = 'Add';
  let placeholder = 'Optional';
  let deleteButton = null;
  if (entry) {
    title = 'Edit palette color';
    submit = 'Save';
    placeholder = '';
    deleteButton = <button type="button" className="palette-color-delete" onClick={() => {
      onDelete(entry.color);
      ref.current?.close();
    }}>Delete color</button>;
  }

  return <dialog ref={ref} className="popover palette-color-dialog" aria-labelledby={id} onClose={onClose}
    onKeyDown={event => event.stopPropagation()}>
    <form className="palette-color-form" onSubmit={event => {
      event.preventDefault();
      if (duplicate || (entry && !name.trim())) return;
      onSave({ color, name: name.trim() });
      ref.current?.close();
    }}>
      <h2 id={id}>{title}</h2>
      <label>Name <input type="text" placeholder={placeholder} required={Boolean(entry)} value={name}
        onChange={event => setName(event.target.value)} /></label>
      <label>Color <input type="color" value={color} onInput={event => setColor(event.currentTarget.value as Color)} /></label>
      {duplicate && <p className="palette-color-error" role="status">{duplicate.name} already uses this color.</p>}
      {entry && <p className="palette-color-delete-note">Deleting this color removes all its voxels.</p>}
      <div className="palette-color-actions">
        {deleteButton}
        <button type="button" onClick={() => ref.current?.close()}>Cancel</button>
        <button type="submit" disabled={Boolean(duplicate || (entry && !name.trim()))}>{submit}</button>
      </div>
    </form>
  </dialog>;
}

function pickHandlers(color: Color, onSlot: PaletteProps['onSlot']) {
  return {
    onClick: () => onSlot(0, color),
    onContextMenu: (event: MouseEvent) => { event.preventDefault(); onSlot(1, color); },
  };
}

/** Darkroom and Arcade: square swatches, with rings for the assigned slots. */
function SwatchGrid({ palette, slots, onSlot, onAdd }: PaletteProps & Pick<PaletteActions, 'onAdd'>) {
  return <div className="swatches" role="group" aria-label="Palette colors">
    {palette.map(({ color, name }) => {
      const assigned = slotsOf(color, slots);
      const className = ['swatch', ...assigned.map(slot => `slot-${slot}`)].join(' ');
      return <button key={color} className={className} aria-label={swatchLabel(name, assigned)}
        title={name} style={{ background: color }} {...pickHandlers(color, onSlot)}>
        {assigned.length > 0 && <SlotBadges assigned={assigned} />}
      </button>;
    })}
    <AddColor onAdd={onAdd} />
  </div>;
}

function SlotBadges({ assigned }: { assigned: number[] }) {
  return <span className="slot-badges" aria-hidden="true">
    {assigned.map(slot => <span key={slot} className={`slot-badge slot-${slot}`}>{slot}</span>)}
  </span>;
}

/** Workshop: a ruled list with a name, slot badges, and an edit button per color. */
function SwatchRows({ palette, slots, onSlot, onAdd, onEdit }: PaletteProps & PaletteActions) {
  return <div className="swatch-rows" role="group" aria-label="Palette colors">
    {palette.map(entry => {
      const { color, name } = entry;
      const assigned = slotsOf(color, slots);
      return <div key={color} className="swatch-row-editable">
        <button className="swatch-row" aria-label={swatchLabel(name, assigned)} title={name} {...pickHandlers(color, onSlot)}>
          <span className="swatch-chip" style={{ background: color }} /><span className="swatch-row-name">{name}</span>
          <SlotBadges assigned={assigned} />
        </button>
        <IconButton label={`Edit ${name}`} onClick={() => onEdit(entry)}><IconPencil size={15} /></IconButton>
      </div>;
    })}
    <AddColor onAdd={onAdd} label="Add color" />
  </div>;
}

/** Workshop in RGB mode: one row per slot, each opening a color picker. */
function SlotRows({ slots, onSlot }: PaletteProps) {
  return <div className="swatch-rows">{slots.map((color, index) =>
    <label key={index} className="swatch-row">
      <span className="swatch-chip" style={{ background: color }} /><span className="swatch-row-name">{hexLabel(color)}</span>
      <SlotBadges assigned={[index + 1]} />
      <input type="color" aria-label={`Color ${index + 1}`} value={color} onChange={event => onSlot(index, event.target.value as Color)} />
    </label>)}</div>;
}

export function Palette(props: PaletteProps) {
  const theme = useTheme();
  const [editing, setEditing] = useState<PaletteEntry | 'add'>();
  const indexed = props.colorMode === 'indexed';
  let title = 'Colors';
  if (indexed) title = 'Palette';
  const actions: PaletteActions = { onAdd: () => setEditing('add'), onEdit: setEditing };
  let dialog = null;
  if (editing) {
    const entry = editing === 'add' ? undefined : editing;
    dialog = <ColorDialog entry={entry} palette={props.palette} onDelete={props.onDeleteColor} onClose={() => setEditing(undefined)} onSave={value => {
      if (entry) props.onEditColor(entry.color, value);
      else props.onAddColor(value);
    }} />;
  }

  if (theme === 'workshop') {
    let rows = <SlotRows {...props} />;
    if (indexed) rows = <SwatchRows {...props} {...actions} />;
    return <Panel className="palette-panel" title={title} actions={<SwapButton onSwap={props.onSwap} />}>
      {rows}{dialog}
    </Panel>;
  }

  let swatches = null;
  if (indexed) swatches = <SwatchGrid {...props} onAdd={actions.onAdd} />;
  return <Panel className="palette-panel" title={title}>
    <div className="color-slots">
      <ColorPair slots={props.slots} palette={props.palette} rgb={!indexed} onSlot={props.onSlot} onEdit={actions.onEdit} />
      <SwapButton onSwap={props.onSwap} />
    </div>
    {swatches}
    {dialog}
  </Panel>;
}
