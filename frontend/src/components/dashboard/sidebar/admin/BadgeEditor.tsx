import { useRef, useState, type PointerEvent } from 'react';
import {
  badgeBackgroundRect, badgeImageSourcePattern, badgeLabels, badgeLayers, badgeLayoutError, badgeSheet, defaultBadgeBack, defaultBadgeLayout,
  maxBadgeBackgroundBytes, maxBadgeLogos, maxBadgeLogoBytes,
  type BadgeBackground, type BadgeLayer, type BadgeLayout, type BadgeLogo, type BadgePosition, type BadgeSide,
} from '../../../../../../shared/event-badges';
import { BadgeArtwork, sampleBadge } from './badge-print';
import './certificate-editor.css';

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

function readBadgeImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read the image.'));
    reader.readAsDataURL(file);
  });
}

export default function BadgeEditor({ layout, onChange, onSave, busy }: {
  layout: BadgeLayout; onChange: (layout: BadgeLayout) => void; onSave: () => void; busy: boolean;
}) {
  const [customCard, setCustomCard] = useState(false);
  const [customPaper, setCustomPaper] = useState(false);
  const [side, setSide] = useState<BadgeSide>('front');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [settingsCollapsed, setSettingsCollapsed] = useState(false);
  const latest = useRef(layout);
  latest.current = layout;
  const visibleSide = layout.flip ? side : 'front';
  const back = layout.back ?? defaultBadgeBack;
  const background = layout.artwork?.[visibleSide];
  const [selected, setSelected] = useState<BadgeLayer>('title');
  const canvas = useRef<SVGSVGElement>(null);
  const drag = useRef<{ offsetX: number; offsetY: number; layer: BadgeLayer } | null>(null);
  const position = layout.layers[selected];
  const update = (patch: Partial<BadgeLayout>) => onChange({ ...latest.current, ...patch });
  const updateLayer = (key: BadgeLayer, patch: Partial<BadgePosition>) =>
    update({ layers: { ...layout.layers, [key]: { ...layout.layers[key], ...patch } } });

  const updateLogo = (index: number, patch: Partial<BadgeLogo>) =>
    update({ logos: layout.logos?.map((logo, current) => current === index ? { ...logo, ...patch } : logo) });
  const updateBackground = (value?: BadgeBackground) => {
    const artwork = { ...latest.current.artwork };
    if (value) artwork[visibleSide] = value;
    else delete artwork[visibleSide];
    update({ artwork });
  };
  const uploadArtwork = async (file: File, kind: BadgeLogo['kind'] | 'background') => {
    setUploadError('');
    setUploading(true);
    try {
      const isBackground = kind === 'background';
      if (file.size > (isBackground ? maxBadgeBackgroundBytes : maxBadgeLogoBytes)) {
        throw new Error(isBackground ? 'Choose a design file up to 1 MB.' : 'Choose a logo file up to 128 KB.');
      }
      const source = await readBadgeImage(file);
      if (!badgeImageSourcePattern.test(source)) throw new Error('Choose a PNG, JPEG, or WebP image.');
      const image = new Image();
      image.src = source;
      await image.decode().catch(() => { throw new Error('Could not open this image. Try another file.'); });
      if (isBackground) {
        updateBackground({ source, mode: 'template', ...badgeBackgroundRect.template });
        return;
      }
      const { logos = [], width, height } = latest.current;
      if (logos.length >= maxBadgeLogos) return;
      const existing = logos.filter(logo => logo.side === visibleSide && logo.kind === kind).length;
      const row = Math.floor(existing / 3);
      const column = existing % 3;
      const onBack = visibleSide === 'back';
      const isEvent = kind === 'event';
      const x = (isEvent && !onBack ? 71 - column * 31 : 7 + column * 31);
      const y = onBack ? (isEvent ? 9 + row * 15 : 71 + row * 12) : (isEvent ? 4 + row * 13 : 86 + row * 6);
      update({ logos: [...logos, {
        kind, side: visibleSide, name: file.name.replace(/\.[^.]+$/, '').trim().slice(0, 80) || 'Logo', source, x, y,
        width: Math.min(20, width * .24), height: Math.max(3, Math.min(12, height * (onBack || isEvent ? .11 : .06))),
      }] });
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : 'Could not upload the image.');
    } finally {
      setUploading(false);
    }
  };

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

  const error = badgeLayoutError(layout);
  const reset = () => {
    setCustomCard(false);
    setCustomPaper(false);
    setSide('front');
    setUploadError('');
    onChange(defaultBadgeLayout);
  };

  return <form className="certificate-editor badge-editor" onSubmit={event => { event.preventDefault(); if (!uploading && !error) onSave(); }}>
    <header className="certificate-editor__header">
      <div>
        <h3>Badge design</h3>
        <p>Arrange artwork and writable fields, then choose how to print the badge.</p>
      </div>
      <button className="certificate-editor__save" disabled={busy || uploading || Boolean(error)}>Save design</button>
    </header>
    <div className={`certificate-editor__workspace${settingsCollapsed ? ' certificate-editor__workspace--collapsed' : ''}`}>
      <section className="certificate-editor__canvas-column badge-preview">
        <div className="certificate-editor__toolbar" role="group" aria-label="Badge design tools">
          <div className="certificate-editor__toolbar-group" role="group" aria-label="Add artwork">
            <span className="certificate-editor__toolbar-label">ADD ARTWORK</span>
            {(['background', 'event', 'sponsor'] as const).map(kind => {
              const label = kind === 'background' ? 'Import design' : kind === 'event' ? 'Upload event logo' : 'Upload sponsor logo';
              const disabled = busy || uploading || (kind !== 'background' && (layout.logos?.length ?? 0) >= maxBadgeLogos);
              return <label key={kind} className={`certificate-editor__tool-button certificate-editor__file-button${disabled ? ' badge-tool-disabled' : ''}`}>
                <span className="certificate-editor__tool-icon" aria-hidden="true">{kind === 'background' ? '⇧' : kind === 'event' ? '▧' : '☆'}</span>
                <span>{kind === 'background' ? 'Import design' : kind === 'event' ? 'Logo' : 'Sponsor'}</span>
                <input aria-label={label}
                  type="file" accept="image/png,image/jpeg,image/webp" disabled={disabled}
                  onChange={event => {
                    const file = event.target.files?.[0];
                    event.target.value = '';
                    if (file) void uploadArtwork(file, kind);
                  }} />
              </label>;
            })}
          </div>
          <div className="certificate-editor__toolbar-group certificate-editor__toolbar-group--edit" role="group" aria-label="Preview and layout">
            <span className="certificate-editor__toolbar-label">LAYOUT</span>
            {layout.flip && (['front', 'back'] as const).map(face => <button key={face} type="button"
              className={`certificate-editor__tool-button${visibleSide === face ? ' is-active' : ''}`}
              aria-pressed={visibleSide === face} onClick={() => setSide(face)}>
              <span className="certificate-editor__tool-icon" aria-hidden="true">{face === 'front' ? '▣' : '▤'}</span>
              <span>{face === 'front' ? 'Front' : 'Back'}</span>
            </button>)}
            <button type="button" className="certificate-editor__tool-button" disabled={busy || uploading} onClick={reset}>
              <span className="certificate-editor__tool-icon" aria-hidden="true">↶</span><span>Reset layout</span>
            </button>
            <button type="button" className="certificate-editor__tool-button" aria-expanded={!settingsCollapsed}
              aria-controls="badge-editor-settings" onClick={() => setSettingsCollapsed(value => !value)}>
              <span className="certificate-editor__tool-icon" aria-hidden="true">{settingsCollapsed ? '‹' : '›'}</span>
              <span>{settingsCollapsed ? 'Show settings' : 'Hide settings'}</span>
            </button>
          </div>
        </div>
        {uploadError && <div className="certificate-editor__notice" role="alert">{uploadError}</div>}
        <div className="badge-stage">
          {previewable && <svg ref={canvas} viewBox={`0 0 ${layout.width} ${layout.height}`} fontFamily="Arial, sans-serif"
            role="img" aria-label="Badge layout preview" onPointerMove={move}
            onLostPointerCapture={() => { drag.current = null; }}>
            <BadgeArtwork layout={layout} badge={sampleBadge} side={visibleSide} selected={selected} startDrag={startDrag} />
          </svg>}
        </div>
        {visibleSide === 'front' && <p className="certificate-editor__canvas-note">Drag text or QR layers on the preview, or use the layout settings.</p>}
        {error && <div className="certificate-editor__notice" role="status">{error}</div>}
      </section>
      <aside id="badge-editor-settings" className="certificate-editor__inspector" aria-label="Badge settings" hidden={settingsCollapsed}>
        <section className="certificate-editor__group badge-controls">
          <h3>Badge and sheet sizes</h3>
          <label>Print sides
            <select value={layout.flip ? 'duplex' : 'front'} onChange={event => {
              update({ flip: event.target.value === 'duplex' ? 'long-edge' : undefined });
              setSide('front');
            }}>
              <option value="front">Front only</option>
              <option value="duplex">Front and back</option>
            </select>
          </label>
          {layout.flip && <label>Duplex flip edge
            <select value={layout.flip} onChange={event => update({ flip: event.target.value === 'short-edge' ? 'short-edge' : 'long-edge' })}>
              <option value="long-edge">Long edge</option>
              <option value="short-edge">Short edge</option>
            </select>
          </label>}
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
        {visibleSide === 'front' ? <section className="certificate-editor__group badge-controls">
          <h3>Front layout</h3>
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
        </section> : <section className="certificate-editor__group badge-controls">
          <h3>Back layout</h3>
          <label>Back text
            <textarea rows={4} maxLength={300} value={back.text}
              onChange={event => update({ back: { ...back, text: event.target.value } })} />
          </label>
          <div className="badge-fields">
            <label>Back text color<input type="color" value={back.ink} onChange={event => update({ back: { ...back, ink: event.target.value } })} /></label>
            <label>Back accent color<input type="color" value={back.accent} onChange={event => update({ back: { ...back, accent: event.target.value } })} /></label>
            <label>Back background<input type="color" value={back.background} onChange={event => update({ back: { ...back, background: event.target.value } })} /></label>
          </div>
        </section>}
        <section className="certificate-editor__group badge-controls" aria-labelledby="badge-artwork-heading">
          <h3 id="badge-artwork-heading">{visibleSide === 'front' ? 'Front artwork' : 'Back artwork'}</h3>
          {background ? <>
            <label className="badge-checkbox"><input type="checkbox" checked={background.mode === 'template'}
              onChange={event => {
                const mode = event.target.checked ? 'template' : 'overlay';
                updateBackground({ ...background, mode, ...badgeBackgroundRect[mode] });
              }} /> Use as full badge template</label>
            <div className="badge-fields">
              {([['x', 'Left'], ['y', 'Top'], ['width', 'Width'], ['height', 'Height'], ['opacity', 'Opacity']] as const).map(([key, label]) =>
                <DimensionInput key={key} label={`Artwork ${label} (%)`}
                  min={key === 'width' || key === 'height' ? 1 : 0} max={100}
                  value={key === 'opacity' ? Math.round(background.opacity * 100) : background[key]}
                  onChange={value => updateBackground({ ...background, [key]: key === 'opacity' ? value / 100 : value })} />
              )}
            </div>
            <button type="button" className="certificate-editor__text-button" disabled={busy || uploading}
              onClick={() => updateBackground()}>Remove imported design</button>
          </> : <p>Import a PNG, JPEG, or WebP design up to 1 MB from the toolbar. Editable badge fields and logos sit above the artwork.</p>}
        </section>
        <section className="certificate-editor__group badge-controls" aria-labelledby="badge-logos-heading">
          <h3 id="badge-logos-heading">Event and sponsor logos</h3>
          <p>Up to {maxBadgeLogos} PNG, JPEG, or WebP logos, 128 KB each. Upload artwork from the toolbar to place it on the previewed side.</p>
          {layout.logos?.map((logo, index) => <fieldset key={index} className="badge-logo-controls">
            <legend>{logo.kind === 'event' ? 'Event logo' : 'Sponsor logo'} · {logo.name}</legend>
            <div className="badge-fields">
              <label>Logo name<input required maxLength={80} value={logo.name} onChange={event => updateLogo(index, { name: event.target.value })} /></label>
              <label>Logo side
                <select value={logo.side} onChange={event => updateLogo(index, { side: event.target.value === 'back' ? 'back' : 'front' })}>
                  <option value="front">Front</option>
                  <option value="back" disabled={!layout.flip && logo.side !== 'back'}>Back</option>
                </select>
              </label>
              <DimensionInput label="Logo left (%)" min={0} max={100} value={logo.x} onChange={x => updateLogo(index, { x })} />
              <DimensionInput label="Logo top (%)" min={0} max={100} value={logo.y} onChange={y => updateLogo(index, { y })} />
              <DimensionInput label="Logo width (mm)" min={3} max={300} value={logo.width} onChange={width => updateLogo(index, { width })} />
              <DimensionInput label="Logo height (mm)" min={3} max={300} value={logo.height} onChange={height => updateLogo(index, { height })} />
            </div>
            <button type="button" className="btn-builder-white" disabled={busy || uploading}
              onClick={() => update({ logos: layout.logos?.filter((_, current) => current !== index) })}>Remove logo</button>
          </fieldset>)}
        </section>
      </aside>
    </div>
  </form>;
}
