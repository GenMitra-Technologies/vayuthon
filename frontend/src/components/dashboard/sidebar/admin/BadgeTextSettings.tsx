import type { BadgePosition } from '../../../../../../shared/event-badges';
import { designFonts } from './design-presets';
import { DimensionInput } from './badge-dimension-input';

export default function BadgeTextSettings({ layer, ink, width, onChange, canHide }: {
  layer: BadgePosition; ink: string; width: number; canHide: boolean; onChange: (patch: Partial<BadgePosition>) => void;
}) {
  return <>
    <div className="badge-fields">
      <label>Font<select value={layer.font ?? 'Arial'} onChange={event => onChange({ font: event.target.value })}>
        {designFonts.map(font => <option key={font}>{font}</option>)}
      </select></label>
      <label>Alignment<select value={layer.align ?? 'start'} onChange={event => onChange({ align: event.target.value as BadgePosition['align'] })}>
        <option value="start">Left</option><option value="middle">Center</option><option value="end">Right</option>
      </select></label>
      <label>Layer color<input type="color" value={layer.color ?? ink} onChange={event => onChange({ color: event.target.value })} /></label>
    </div>
    <details className="badge-editor__advanced">
      <summary>More typography</summary>
      <div className="badge-fields">
        <DimensionInput label="Text width (mm)" value={layer.width ?? Math.max(3, width - width * layer.x / 100 - 3)} min={3} max={300} onChange={width => onChange({ width })} />
        <DimensionInput label="Text box height (mm)" value={layer.height ?? layer.size + 3} min={3} max={300} onChange={height => onChange({ height })} />
        <DimensionInput label="Rotation (°)" value={layer.rotation ?? 0} min={-180} max={180} onChange={rotation => onChange({ rotation })} />
        <DimensionInput label="Letter spacing (mm)" value={layer.letterSpacing ?? 0} min={-2} max={10} onChange={letterSpacing => onChange({ letterSpacing })} />
        <DimensionInput label="Line spacing (mm)" value={layer.lineHeight ?? layer.size * 1.25} min={2} max={30} onChange={lineHeight => onChange({ lineHeight })} />
        <DimensionInput label="Layer opacity (%)" value={Math.round((layer.opacity ?? 1) * 100)} min={0} max={100} onChange={opacity => onChange({ opacity: opacity / 100 })} />
      </div>
      <div className="badge-editor__text-style">
        <label className="badge-checkbox"><input type="checkbox" checked={layer.bold !== false} onChange={event => onChange({ bold: event.target.checked })} /> Bold</label>
        <label className="badge-checkbox"><input type="checkbox" checked={layer.italic ?? false} onChange={event => onChange({ italic: event.target.checked })} /> Italic</label>
        {canHide && <label className="badge-checkbox"><input type="checkbox" checked={layer.hidden ?? false} onChange={event => onChange({ hidden: event.target.checked })} /> Hide layer</label>}
      </div>
    </details>
  </>;
}
