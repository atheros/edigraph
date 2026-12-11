import { useRef, useState, type MouseEvent } from 'react';
import { IconArrowsLeftRight, IconPlus } from '@tabler/icons-react';
import { Panel } from '../components/Panel.tsx';
import { useDismiss } from '../components/useDismiss.ts';
import type { Color, Profile } from '../core/model.ts';
import { useTheme } from '../ThemeContext.ts';

export type PaletteProps = {
  colorMode: Profile['colorMode'];
  palette: Color[];
  slots: [Color, Color];
  onSlot: (index: number, color: Color) => void;
  onSwap: () => void;
  onAddColor: (color: Color) => void;
};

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

function swatchName(color: Color, assigned: number[]) {
  let name = `Color ${hexLabel(color)}`;
  if (assigned.length) name += `, assigned to color ${assigned.join(' and ')}`;
  return `${name}. Left click: color 1, right click: color 2`;
}

/** One of the two active color slots. In RGB mode it opens a color picker. */
function ColorChip({ slot, color, editable, onSlot }: { slot: number; color: Color; editable: boolean; onSlot: PaletteProps['onSlot'] }) {
  const style = { background: color, color: readableInk(color) };
  const mouse = slot === 1 ? 'left' : 'right';
  if (!editable) {
    return <span className={`color-chip slot-${slot}`} style={style} role="img"
      aria-label={`Color ${slot}, ${mouse} mouse: ${hexLabel(color)}`}>{slot}</span>;
  }
  return <label className={`color-chip slot-${slot}`} style={style} title={`Color ${slot} (${mouse} mouse)`}>{slot}
    <input type="color" aria-label={`Color ${slot}, ${mouse} mouse`} value={color}
      onChange={event => onSlot(slot - 1, event.target.value as Color)} /></label>;
}

function ColorPair({ slots, editable, onSlot }: { slots: [Color, Color]; editable: boolean; onSlot: PaletteProps['onSlot'] }) {
  return <div className="color-pair">
    <ColorChip slot={2} color={slots[1]} editable={editable} onSlot={onSlot} />
    <ColorChip slot={1} color={slots[0]} editable={editable} onSlot={onSlot} />
  </div>;
}

function SwapButton({ onSwap }: { onSwap: () => void }) {
  return <button className="swap-button" title="Swap colors (X)" aria-label="Swap colors (X)" onClick={onSwap}>
    <IconArrowsLeftRight size={15} /></button>;
}

/** The + control that adds an RGB color to the palette from a small popover. */
function AddColor({ onAddColor, label }: { onAddColor: PaletteProps['onAddColor']; label?: string }) {
  const [open, setOpen] = useState(false);
  const [color, setColor] = useState<Color>('#7c62df');
  const control = useRef<HTMLDivElement>(null);
  useDismiss(control, open, () => setOpen(false));
  let form = null;
  if (open) {
    form = <form className="popover palette-add-form" onSubmit={event => {
      event.preventDefault();
      onAddColor(color);
      setOpen(false);
    }}>
      <input aria-label="New palette color" type="color" value={color} onChange={event => setColor(event.target.value as Color)} />
      <span className="palette-add-hex">{hexLabel(color)}</span>
      <button className="palette-add-submit">Add</button>
    </form>;
  }
  let text = null;
  if (label) text = <span className="swatch-row-name">{label}</span>;
  return <div className="menu-control add-color" ref={control}>
    <button className="swatch-add" title="Add palette color" aria-label="Add palette color" aria-expanded={open}
      onClick={() => setOpen(value => !value)}><span className="swatch-add-box"><IconPlus size={13} /></span>{text}</button>
    {form}
  </div>;
}

function pickHandlers(color: Color, onSlot: PaletteProps['onSlot']) {
  return {
    onClick: () => onSlot(0, color),
    onContextMenu: (event: MouseEvent) => { event.preventDefault(); onSlot(1, color); },
  };
}

/** Darkroom and Arcade: square swatches, with rings for the assigned slots. */
function SwatchGrid({ palette, slots, onSlot, onAddColor }: PaletteProps) {
  return <div className="swatches" role="list" aria-label="Palette colors">
    {palette.map(color => {
      const assigned = slotsOf(color, slots);
      const className = ['swatch', ...assigned.map(slot => `slot-${slot}`)].join(' ');
      return <button key={color} role="listitem" className={className} aria-label={swatchName(color, assigned)}
        title={hexLabel(color)} style={{ background: color }} {...pickHandlers(color, onSlot)} />;
    })}
    <AddColor onAddColor={onAddColor} />
  </div>;
}

function SlotBadges({ assigned }: { assigned: number[] }) {
  return <span className="slot-badges">{assigned.map(slot => <span key={slot} className={`slot-badge slot-${slot}`}>{slot}</span>)}</span>;
}

/** Workshop: a ruled list with the hex value and slot badges. */
function SwatchRows({ palette, slots, onSlot, onAddColor }: PaletteProps) {
  return <div className="swatch-rows" role="list" aria-label="Palette colors">
    {palette.map(color => {
      const assigned = slotsOf(color, slots);
      return <button key={color} role="listitem" className="swatch-row" aria-label={swatchName(color, assigned)}
        {...pickHandlers(color, onSlot)}>
        <span className="swatch-chip" style={{ background: color }} /><span className="swatch-row-name">{hexLabel(color)}</span>
        <SlotBadges assigned={assigned} />
      </button>;
    })}
    <AddColor onAddColor={onAddColor} label="Add RGB color" />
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
  const indexed = props.colorMode === 'indexed';
  let title = 'Colors';
  if (indexed) title = 'Palette';

  if (theme === 'workshop') {
    let rows = <SlotRows {...props} />;
    if (indexed) rows = <SwatchRows {...props} />;
    return <Panel className="palette-panel" title={title} actions={<SwapButton onSwap={props.onSwap} />}>{rows}</Panel>;
  }

  let swatches = null;
  if (indexed) swatches = <SwatchGrid {...props} />;
  return <Panel className="palette-panel" title={title}>
    <div className="color-slots">
      <ColorPair slots={props.slots} editable={!indexed} onSlot={props.onSlot} />
      <SwapButton onSwap={props.onSwap} />
    </div>
    {swatches}
  </Panel>;
}
