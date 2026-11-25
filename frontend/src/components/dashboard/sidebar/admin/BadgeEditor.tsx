import { useRef, useState, type PointerEvent } from 'react';
import {
  badgeLabels, badgeLayers, badgeLayoutError, badgeSheet, defaultBadgeLayout,
  type BadgeLayer, type BadgeLayout, type BadgePosition,
} from '../../../../../../shared/event-badges';
import { BadgeArtwork, sampleBadge } from './badge-print';

const cards = [
  ['Event badge, portrait', 70, 100],
  ['CR80, landscape', 85.6, 53.98],
  ['CR80, portrait', 53.98, 85.6],
  ['Lanyard, portrait', 90, 120],
] as const;
const papers = [
  ['A4, portrait', 210, 297],
  ['A4, landscape', 297, 210],
  ['A3, portrait', 297, 420],
  ['A3, landscape', 420, 297],
  ['US Letter, portrait', 215.9, 279.4],
  ['US Letter, landscape', 279.4, 215.9],
  ['US Legal, portrait', 215.9, 355.6],
] as const;

export function DimensionInput({ label, value, min, max, step = 'any', onChange }: {
  label: string; value: number; min: number; max: number; step?: string; onChange: (value: number) => void;
}) {
  return <label>{label}
    <input type="number" required min={min} max={max} step={step} value={Number.isNaN(value) ? '' : value}
      onChange={event => onChange(event.target.valueAsNumber)} />
  </label>;
}

export default function BadgeEditor({ layout, onChange, onSave, busy }: {
  layout: BadgeLayout; onChange: (layout: BadgeLayout) => void; onSave: () => void; busy: boolean;
}) {
  const [customCard, setCustomCard] = useState(false);
  const [customPaper, setCustomPaper] = useState(false);
  const [selected, setSelected] = useState<BadgeLayer>('title');
  const canvas = useRef<SVGSVGElement>(null);
  const drag = useRef<{ offsetX: number; offsetY: number; layer: BadgeLayer } | null>(null);
  const position = layout.layers[selected];
  const update = (patch: Partial<BadgeLayout>) => onChange({ ...layout, ...patch });
  const updateLayer = (key: BadgeLayer, patch: Partial<BadgePosition>) =>
    update({ layers: { ...layout.layers, [key]: { ...layout.layers[key], ...patch } } });

  const preset = (width: number, height: number) => {
    const landscape = width > height;
    const scale = Math.min(width / defaultBadgeLayout.width, height / defaultBadgeLayout.height);
    const layers = { ...layout.layers };
    for (const key of badgeLayers) {
      const position = defaultBadgeLayout.layers[key];
      layers[key] = { ...position, text: layout.layers[key].text, size: Math.max(2, Math.round(position.size * scale * 10) / 10) };
    }
    if (landscape) {
      layers.name.y = 31;
      layers.team.y = 51;
      layers.affiliation.y = 71;
      layers.qr = { ...layers.qr, x: 79, y: 55, size: 21 };
    } else {
      layers.qr.size = Math.max(18, layers.qr.size);
      layers.qr.y = Math.min(78, 100 * (height - layers.qr.size / 2 - 6) / height);
    }
    update({ width, height, layers });
  };

  const point = (event: PointerEvent<SVGElement>) => {
    const svg = canvas.current;
    const matrix = svg?.getScreenCTM();
    if (!svg || !matrix) return null;
    const location = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    return { x: location.x * 100 / layout.width, y: location.y * 100 / layout.height };
  };
  const startDrag = (layer: BadgeLayer, event: PointerEvent<SVGGElement>) => {
    const origin = point(event);
    if (!origin) return;
    setSelected(layer);
    drag.current = { layer, offsetX: origin.x - layout.layers[layer].x, offsetY: origin.y - layout.layers[layer].y };
    canvas.current?.setPointerCapture(event.pointerId);
  };
  const move = (event: PointerEvent<SVGSVGElement>) => {
    const active = drag.current;
    const location = point(event);
    if (!active || !location) return;
    const clamp = (value: number) => Math.round(Math.min(100, Math.max(0, value)) * 10) / 10;
    updateLayer(active.layer, { x: clamp(location.x - active.offsetX), y: clamp(location.y - active.offsetY) });
  };
  const previewable = layout.width > 0 && layout.height > 0 && badgeLayers.every(key =>
    [layout.layers[key].x, layout.layers[key].y, layout.layers[key].size].every(Number.isFinite));
  const sheet = badgeSheet(layout);

  return <form className="dashboard-panel badge-editor" onSubmit={event => { event.preventDefault(); onSave(); }}>
    <div className="badge-editor-grid">
      <section className="badge-preview">
        <h3>Badge preview</h3>
        {previewable && <svg ref={canvas} viewBox={`0 0 ${layout.width} ${layout.height}`} fontFamily="Arial, sans-serif"
          role="img" aria-label="Badge layout preview" onPointerMove={move}
          onLostPointerCapture={() => { drag.current = null; }}>
          <BadgeArtwork layout={layout} badge={sampleBadge} selected={selected} startDrag={startDrag} />
        </svg>}
        <p>Drag a layer in the preview or use its position controls.</p>
      </section>
      <section className="badge-controls">
        <h3>Badge and sheet sizes</h3>
        <label>Badge preset
          <select value={customCard ? -1 : cards.findIndex(([, width, height]) => layout.width === width && layout.height === height)}
            onChange={event => {
              const card = cards[Number(event.target.value)];
              setCustomCard(!card);
              if (card) preset(card[1], card[2]);
            }}>
            <option value={-1}>Custom</option>
            {cards.map(([name], index) => <option key={name} value={index}>{name}</option>)}
          </select>
        </label>
        <div className="badge-fields">
          <DimensionInput label="Badge width (mm)" min={35} max={300} value={layout.width} onChange={width => update({ width })} />
          <DimensionInput label="Badge height (mm)" min={35} max={300} value={layout.height} onChange={height => update({ height })} />
        </div>
        <label>Sheet preset
          <select value={customPaper ? -1 : papers.findIndex(([, width, height]) => layout.paperWidth === width && layout.paperHeight === height)}
            onChange={event => {
              const paper = papers[Number(event.target.value)];
              setCustomPaper(!paper);
              if (paper) update({ paperWidth: paper[1], paperHeight: paper[2] });
            }}>
            <option value={-1}>Custom</option>
            {papers.map(([name], index) => <option key={name} value={index}>{name}</option>)}
          </select>
        </label>
        <div className="badge-fields">
          <DimensionInput label="Sheet width (mm)" min={35} max={600} value={layout.paperWidth} onChange={paperWidth => update({ paperWidth })} />
          <DimensionInput label="Sheet height (mm)" min={35} max={600} value={layout.paperHeight} onChange={paperHeight => update({ paperHeight })} />
          <DimensionInput label="Sheet margin (mm)" min={0} max={50} value={layout.margin} onChange={margin => update({ margin })} />
          <DimensionInput label="Badge spacing (mm)" min={0} max={30} value={layout.gap} onChange={gap => update({ gap })} />
        </div>
        <label className="badge-checkbox"><input type="checkbox" checked={layout.cropMarks}
          onChange={event => update({ cropMarks: event.target.checked })} /> Show cut marks</label>
        <p>{sheet.perSheet > 0 ? `${sheet.columns} × ${sheet.rows} cards per sheet` : 'No cards fit on this sheet.'}</p>
      </section>
      <section className="badge-controls">
        <h3>Badge layout</h3>
        <label>Layer
          <select value={selected} onChange={event => setSelected(event.target.value as BadgeLayer)}>
            {badgeLayers.map(key => <option key={key} value={key}>{badgeLabels[key]}</option>)}
          </select>
        </label>
        {selected !== 'qr' && <label>Text
          <input required maxLength={80} value={position.text} onChange={event => updateLayer(selected, { text: event.target.value })} />
        </label>}
        <div className="badge-fields">
          <DimensionInput label="Horizontal position (%)" min={0} max={100} value={position.x} onChange={x => updateLayer(selected, { x })} />
          <DimensionInput label="Vertical position (%)" min={0} max={100} value={position.y} onChange={y => updateLayer(selected, { y })} />
          <DimensionInput label={selected === 'qr' ? 'QR width (mm)' : 'Text size (mm)'} min={selected === 'qr' ? 18 : 2}
            max={selected === 'qr' ? 80 : 20} value={position.size} onChange={size => updateLayer(selected, { size })} />
        </div>
        <div className="badge-fields">
          <label>Text color<input type="color" value={layout.ink} onChange={event => update({ ink: event.target.value })} /></label>
          <label>Accent color<input type="color" value={layout.accent} onChange={event => update({ accent: event.target.value })} /></label>
          <label>Background<input type="color" value={layout.background} onChange={event => update({ background: event.target.value })} /></label>
        </div>
      </section>
    </div>
    {badgeLayoutError(layout) && <p role="status">{badgeLayoutError(layout)}</p>}
    <div className="badge-actions">
      <button className="btn-builder" disabled={busy || Boolean(badgeLayoutError(layout))}>Save design</button>
      <button type="button" className="btn-builder-white" disabled={busy} onClick={() => { setCustomCard(false); setCustomPaper(false); onChange(defaultBadgeLayout); }}>Reset layout</button>
    </div>
  </form>;
}
