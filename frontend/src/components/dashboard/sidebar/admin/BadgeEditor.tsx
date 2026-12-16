import { useRef, useState, type PointerEvent, type ReactNode } from 'react';
import {
  badgeBackgroundRect, badgeImageSourcePattern, badgeLabels, badgeLayers, badgeLayoutError, badgeSheet, defaultBadgeBack, defaultBadgeLayout,
  maxBadgeBackgroundBytes, maxBadgeLogos, maxBadgeLogoBytes, maxBadgeTextLayers,
  type BadgeBackground, type BadgeLayer, type BadgeLayout, type BadgeLogo, type BadgePosition, type BadgeSide,
} from '../../../../../../shared/event-badges';
import { BadgeArtwork, badgeTextBox, sampleBadge, type BadgeResize, type BadgeSelection } from './badge-print';
import BadgeTextSettings from './BadgeTextSettings';
import { DimensionInput } from './badge-dimension-input';
import { designThemes } from './design-presets';
import './badges.css';

type EditorSelection = BadgeSelection | 'back:message';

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

function readBadgeImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read the image.'));
    reader.readAsDataURL(file);
  });
}

function BadgeSettingsSection({ title, children, initiallyOpen = true }: {
  title: string; children: ReactNode; initiallyOpen?: boolean;
}) {
  return <details className="badge-editor__group badge-settings-group" open={initiallyOpen}>
    <summary>{title}</summary>
    <div className="badge-controls">{children}</div>
  </details>;
}

export default function BadgeEditor({ layout, designName, onChange, onSave, onSaveVersion, onPrint, busy }: {
  layout: BadgeLayout; designName?: string; onChange: (layout: BadgeLayout) => void; onSave: () => void; onSaveVersion: () => void; onPrint: () => void; busy: boolean;
}) {
  const [customCard, setCustomCard] = useState(false);
  const [customPaper, setCustomPaper] = useState(false);
  const [side, setSide] = useState<BadgeSide>('front');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [settingsCollapsed, setSettingsCollapsed] = useState(false);
  const [settingsView, setSettingsView] = useState<'layers' | 'appearance' | 'print'>('layers');
  const settingsScroll = useRef<HTMLDivElement>(null);
  const openSettings = (view: typeof settingsView) => {
    if (settingsView !== view && settingsScroll.current) settingsScroll.current.scrollTop = 0;
    setSettingsView(view);
  };
  const latest = useRef(layout);
  latest.current = layout;
  const visibleSide = layout.flip ? side : 'front';
  const back = layout.back ?? defaultBadgeBack;
  const background = layout.artwork?.[visibleSide];
  const [selected, setSelected] = useState<EditorSelection>('title');
  const [safeArea, setSafeArea] = useState(true);
  const history = useRef<{ undo: BadgeLayout[]; redo: BadgeLayout[] }>({ undo: [], redo: [] });
  const canvas = useRef<SVGSVGElement>(null);
  const drag = useRef<{
    layer: BadgeSelection;
    resize?: BadgeResize;
    origin: { x: number; y: number };
    initial: { x: number; y: number; width?: number; height?: number; size?: number; align?: BadgePosition['align'] };
    snapshot: BadgeLayout;
  } | null>(null);
  const setLayout = (next: BadgeLayout) => {
    latest.current = next;
    onChange(next);
  };
  const remember = (previous: BadgeLayout) => {
    history.current.undo = [...history.current.undo.slice(-49), previous];
    history.current.redo = [];
  };
  const update = (patch: Partial<BadgeLayout>) => {
    const current = latest.current;
    if (!drag.current) remember(current);
    setLayout({ ...current, ...patch });
  };
  const travelHistory = (direction: 'undo' | 'redo') => {
    const target = history.current[direction].pop();
    if (!target) return;
    history.current[direction === 'undo' ? 'redo' : 'undo'].push(latest.current);
    setLayout(target);
  };

  const imageIndex = selected.startsWith('image:') ? Number(selected.slice(6)) : -1;
  const activeImage = layout.logos?.[imageIndex];
  const customText = layout.textLayers?.find(layer => `text:${layer.id}` === selected);
  const builtIn = badgeLayers.find(key => key === selected);
  const position = customText ?? (builtIn && layout.layers[builtIn]);
  const updateLogo = (index: number, patch: Partial<BadgeLogo>) =>
    update({ logos: latest.current.logos?.map((logo, current) => current === index ? { ...logo, ...patch } : logo) });
  const updateLayer = (key: BadgeSelection, patch: Partial<BadgePosition & BadgeLogo>) => {
    const current = latest.current;
    if (key.startsWith('image:')) {
      updateLogo(Number(key.slice(6)), patch);
    } else if (key.startsWith('text:')) {
      update({ textLayers: current.textLayers?.map(layer => `text:${layer.id}` === key ? { ...layer, ...patch } : layer) });
    } else {
      const builtIn = key as BadgeLayer;
      update({ layers: { ...current.layers, [builtIn]: { ...current.layers[builtIn], ...patch } } });
    }
  };

  const addText = () => {
    const id = crypto.randomUUID();
    update({ textLayers: [...(layout.textLayers ?? []), {
      id, side: visibleSide, text: 'New text', x: 12, y: 64, size: 3.5, width: layout.width * .65, height: 8, autoFit: true,
    }] });
    setSelected(`text:${id}`);
    openSettings('layers');
  };

  const removeSelected = () => {
    if (activeImage) {
      update({ logos: layout.logos?.filter((_, index) => index !== imageIndex) });
      setSelected('title');
    } else if (selected === 'back:message') {
      update({ back: { ...back, text: '' } });
      setSelected('title');
    } else if (customText) {
      update({ textLayers: layout.textLayers?.filter(layer => layer.id !== customText.id) });
      setSelected('title');
    } else if (builtIn && builtIn !== 'qr') {
      updateLayer(builtIn, { hidden: !layout.layers[builtIn].hidden });
    }
  };

  const moveSelected = (direction: -1 | 1) => {
    const nextLayer = layerPeers[layerRank + direction];
    if (!nextLayer) return;
    const swap = <T,>(items: T[], index: number, next: number) => {
      const result = [...items];
      [result[index], result[next]] = [result[next], result[index]];
      return result;
    };
    if (activeImage && layout.logos) {
      const next = Number(nextLayer.slice(6));
      update({ logos: swap(layout.logos, imageIndex, next) });
      setSelected(nextLayer);
    } else if (customText && layout.textLayers) {
      const next = layout.textLayers.findIndex(layer => `text:${layer.id}` === nextLayer);
      update({ textLayers: swap(layout.textLayers, layout.textLayers.indexOf(customText), next) });
    } else if (builtIn && builtIn !== 'qr') {
      const order = layout.layerOrder ?? badgeLayers.filter(key => key !== 'qr');
      update({ layerOrder: swap(order, layerRank, layerRank + direction) });
    }
  };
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
        openSettings('appearance');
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
      setSelected(`image:${logos.length}`);
      openSettings('layers');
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
  const startDrag = (layer: BadgeSelection, event: PointerEvent<SVGElement>, resize?: BadgeResize) => {
    const origin = point(event);
    const current = latest.current;
    const initial = layer.startsWith('image:')
      ? current.logos?.[Number(layer.slice(6))]
      : layer.startsWith('text:')
        ? current.textLayers?.find(text => `text:${text.id}` === layer)
        : current.layers[layer as BadgeLayer];
    if (!origin || !initial || busy) return;
    setSelected(layer);
    openSettings('layers');
    drag.current = { layer, origin, initial, resize, snapshot: current };
    canvas.current?.setPointerCapture(event.pointerId);
  };
  const move = (event: PointerEvent<SVGSVGElement>) => {
    const active = drag.current;
    const location = point(event);
    if (!active || !location) return;
    const { layer, origin, initial } = active;
    const dx = location.x - origin.x;
    const dy = location.y - origin.y;
    const clamp = (value: number, min: number, max: number) => Math.round(Math.min(max, Math.max(min, value)) * 10) / 10;
    const current = latest.current;
    const isImage = layer.startsWith('image:');
    if (!active.resize) {
      const limitX = isImage ? Math.floor((100 - (initial.width ?? 3) * 100 / current.width) * 10) / 10 : 100;
      const limitY = isImage ? Math.floor((100 - (initial.height ?? 3) * 100 / current.height) * 10) / 10 : 100;
      updateLayer(layer, { x: clamp(initial.x + dx, 0, limitX), y: clamp(initial.y + dy, 0, limitY) });
      return;
    }
    const moveX = dx * current.width / 100;
    const moveY = dy * current.height / 100;
    if (layer === 'qr') {
      const delta = Math.abs(moveX) >= Math.abs(moveY) ? moveX : moveY;
      const centerX = initial.x * current.width / 100;
      const centerY = initial.y * current.height / 100;
      const maxSize = Math.min(80, 2 * Math.min(centerX - 1, current.width - centerX - 1, centerY - 1, current.height - centerY - 5));
      updateLayer(layer, { size: clamp((initial.size ?? 25) + delta, 18, Math.max(18, Math.floor(maxSize * 10) / 10)) });
    } else {
      const maxWidth = isImage ? Math.max(3, Math.floor(current.width * (100 - initial.x) / 10) / 10) : 300;
      const maxHeight = isImage ? Math.max(3, Math.floor(current.height * (100 - initial.y) / 10) / 10) : 300;
      const patch: Partial<BadgePosition> = {};
      if (active.resize.axis !== 'height') {
        patch.width = clamp(active.resize.width + moveX, 3, maxWidth);
        const anchor = initial.align === 'middle' ? .5 : initial.align === 'end' ? 1 : 0;
        if (anchor) patch.x = clamp(initial.x + (patch.width - active.resize.width) * anchor * 100 / current.width, 0, 100);
      }
      if (active.resize.axis !== 'width') patch.height = clamp(active.resize.height + moveY, 3, maxHeight);
      updateLayer(layer, patch);
    }
  };
  const endDrag = () => {
    const active = drag.current;
    drag.current = null;
    if (active && active.snapshot !== latest.current) {
      remember(active.snapshot);
      setLayout({ ...latest.current });
    }
  };
  const previewable = layout.width > 0 && layout.height > 0 && badgeLayers.every(key =>
    [layout.layers[key].x, layout.layers[key].y, layout.layers[key].size].every(Number.isFinite));
  const sheet = badgeSheet(layout);

  const error = badgeLayoutError(layout);
  const qrStyle = layout.qrStyle ?? { ink: '#000000', paper: '#ffffff', caption: true };
  const toolsDisabled = busy || uploading;
  const editingSavedBackText = visibleSide === 'back' && selected === 'back:message';
  const hasVisibleLayers = visibleSide === 'front' || Boolean(back.text) || editingSavedBackText
    || layout.textLayers?.some(layer => layer.side === visibleSide) || layout.logos?.some(logo => logo.side === visibleSide);
  const editSelected = editingSavedBackText || activeImage?.side === visibleSide || customText?.side === visibleSide || (visibleSide === 'front' && !!builtIn);
  const removeLayerLabel = editSelected && builtIn && builtIn !== 'qr'
    ? position?.hidden ? 'Show selected layer' : 'Hide selected layer'
    : 'Delete selected layer';
  const layerPeers: BadgeSelection[] = activeImage
    ? (layout.logos ?? []).flatMap((logo, index) => logo.side === visibleSide ? [`image:${index}` as const] : [])
    : customText
      ? (layout.textLayers ?? []).filter(layer => layer.side === visibleSide).map(layer => `text:${layer.id}` as const)
      : layout.layerOrder ?? badgeLayers.filter(key => key !== 'qr');
  const layerRank = selected === 'back:message' ? -1 : layerPeers.indexOf(selected);
  const editableLayer = selected === 'back:message' ? undefined : selected;
  const layerText = position && editSelected && editableLayer && selected !== 'qr' ? position : undefined;
  const reset = () => {
    setCustomCard(false);
    setCustomPaper(false);
    setSide('front');
    setUploadError('');
    remember(latest.current);
    setLayout(defaultBadgeLayout);
  };

  return <form className="dashboard-panel badge-editor" onSubmit={event => { event.preventDefault(); if (!toolsDisabled && !error) onSave(); }}
    onKeyDown={event => {
      if (toolsDisabled || (event.target instanceof HTMLElement && event.target.closest('input, textarea, select, [contenteditable]'))) return;
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        travelHistory(event.shiftKey ? 'redo' : 'undo');
      }
    }}>
    <header className="badge-editor__header">
      <h3 className="dashboard-panel-title">{designName ?? 'Badge design'}</h3>
      <div className="badge-editor__header-actions">
        <div role="group" aria-label="Print proof"><button type="button" className="btn-builder-white" disabled={toolsDisabled || !!error} onClick={onPrint}>Print / Save PDF proof</button></div>
        <button type="button" className="btn-builder-white" disabled={toolsDisabled || Boolean(error)} onClick={onSaveVersion}>Save as version</button>
        <button className="btn-builder-orange" disabled={toolsDisabled || Boolean(error)}>Save design</button>
      </div>
    </header>
    <div className={`badge-editor__workspace${settingsCollapsed ? ' badge-editor__workspace--collapsed' : ''}`}>
      <div className="badge-editor__toolbar" role="group" aria-label="Badge design tools">
        <div className="badge-editor__toolbar-group" role="group" aria-label="Add layers and artwork">
          <button type="button" className="badge-editor__tool-button badge-editor__tool-button--accent"
            disabled={toolsDisabled || (layout.textLayers?.length ?? 0) >= maxBadgeTextLayers} onClick={addText}>
            <span className="badge-editor__tool-icon" aria-hidden="true">T</span><span>Text</span>
          </button>
          {(['background', 'event', 'sponsor', 'signature'] as const).map(kind => {
            const label = kind === 'background' ? 'Import design' : kind === 'event' ? 'Upload event logo' : kind === 'sponsor' ? 'Upload sponsor logo' : 'Upload signature';
            const disabled = busy || uploading || (kind !== 'background' && (layout.logos?.length ?? 0) >= maxBadgeLogos);
            const fileLimit = kind === 'background' ? '1 MB' : '128 KB';
            return <label key={kind} title={`${label} · PNG, JPEG, or WebP · ${fileLimit} max`} className={`badge-editor__tool-button badge-editor__file-button${disabled ? ' badge-tool-disabled' : ''}`}>
              <span className="badge-editor__tool-icon" aria-hidden="true">{kind === 'background' ? '⇧' : kind === 'event' ? '▧' : kind === 'sponsor' ? '☆' : '✍'}</span>
              <span>{kind === 'background' ? 'Import design' : kind === 'event' ? 'Logo' : kind === 'sponsor' ? 'Sponsor' : 'Signature'}</span>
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
        <div className="badge-editor__toolbar-group" role="group" aria-label="History">
          <button type="button" className="badge-editor__tool-button" disabled={toolsDisabled || !history.current.undo.length} onClick={() => travelHistory('undo')}>
            <span className="badge-editor__tool-icon" aria-hidden="true">↶</span><span>Undo</span>
          </button>
          <button type="button" className="badge-editor__tool-button" disabled={toolsDisabled || !history.current.redo.length} onClick={() => travelHistory('redo')}>
            <span className="badge-editor__tool-icon" aria-hidden="true">↷</span><span>Redo</span>
          </button>
        </div>
        <div className="badge-editor__toolbar-group" role="group" aria-label="Remove badge artwork">
          <button type="button" className="badge-editor__tool-button badge-editor__tool-button--delete"
            disabled={toolsDisabled || !editSelected || selected === 'qr'} onClick={removeSelected}>
            <span className="badge-editor__tool-icon" aria-hidden="true">×</span><span>{removeLayerLabel}</span>
          </button>
          {background && <button type="button" className="badge-editor__tool-button badge-editor__tool-button--delete"
            disabled={toolsDisabled} onClick={() => updateBackground()}>
            <span className="badge-editor__tool-icon" aria-hidden="true">×</span><span>Remove background</span>
          </button>}
        </div>
        <div className="badge-editor__toolbar-group" role="group" aria-label="Layout controls">
          <button type="button" className="badge-editor__tool-button" disabled={busy || uploading} onClick={reset}>
            <span className="badge-editor__tool-icon" aria-hidden="true">↶</span><span>Reset layout</span>
          </button>
          <button type="button" className="badge-editor__tool-button" aria-expanded={!settingsCollapsed}
            aria-controls="badge-editor-settings" onClick={() => setSettingsCollapsed(value => !value)}>
            <span className="badge-editor__tool-icon" aria-hidden="true">{settingsCollapsed ? '‹' : '›'}</span>
            <span>{settingsCollapsed ? 'Show settings' : 'Hide settings'}</span>
          </button>
        </div>
      </div>
      {uploadError && <div className="badge-editor__notice" role="alert">{uploadError}</div>}
      <div className="badge-editor__canvas-column">
        <div className="badge-editor__preview-bar">
          <div>
            <strong>{visibleSide === 'front' ? 'Front preview' : 'Back preview'}</strong>
            {previewable && <span>{layout.width} × {layout.height} mm</span>}
            {layout.lanyardClearance && <span>{layout.lanyardClearance} mm lanyard clearance</span>}
          </div>
          <div className="badge-editor__preview-controls">
            <label className="badge-preview-guide"><input type="checkbox" checked={safeArea}
              onChange={event => setSafeArea(event.target.checked)} /> Show safe area in preview</label>
            {layout.flip && <div className="badge-editor__face-switch" role="group" aria-label="Preview side">
                {(['front', 'back'] as const).map(face => <button key={face} type="button"
                  className={`badge-editor__face-button${visibleSide === face ? ' is-active' : ''}`}
                  aria-pressed={visibleSide === face} onClick={() => setSide(face)}>
                  <span>{face === 'front' ? 'Front' : 'Back'}</span>
                </button>)}
            </div>}
          </div>
        </div>
        <div className="badge-stage">
          {previewable && <svg ref={canvas} viewBox={`0 0 ${layout.width} ${layout.height}`}
            style={{ width: `min(100%, ${420 * layout.width / layout.height}px)` }} fontFamily="Arial, sans-serif"
            role="img" aria-label="Badge layout preview" onPointerMove={move}
            onLostPointerCapture={endDrag}>
            <BadgeArtwork layout={layout} badge={sampleBadge} side={visibleSide} selected={selected === 'back:message' ? undefined : selected} startDrag={startDrag} />
            {layout.lanyardClearance && <g aria-label="Lanyard clearance guide" pointerEvents="none">
              <rect width={layout.width} height={layout.lanyardClearance} fill="#f97316" opacity=".14" />
              <line x1="0" x2={layout.width} y1={layout.lanyardClearance} y2={layout.lanyardClearance}
                stroke="#c2410c" strokeWidth=".35" strokeDasharray="1 1" />
            </g>}
            {safeArea && <rect x="3" y="3" width={Math.max(0, layout.width - 6)} height={Math.max(0, layout.height - 6)}
              fill="none" stroke="#f97316" strokeWidth=".35" strokeDasharray="1 1" pointerEvents="none" />}
          </svg>}
        </div>
      </div>
      <aside id="badge-editor-settings" className="badge-editor__inspector" aria-label="Badge settings" hidden={settingsCollapsed}>
        <div className="badge-settings-switch" role="group" aria-label="Badge settings view">
          {([['layers', 'Layers'], ['appearance', 'Appearance'], ['print', 'Print settings']] as const).map(([view, label]) =>
            <button key={view} type="button" aria-pressed={settingsView === view} aria-controls={`badge-settings-${view}`}
              onClick={() => openSettings(view)}>{label}</button>)}
        </div>
        <div ref={settingsScroll} className="badge-editor__settings-scroll">
          <div id="badge-settings-layers" className="badge-settings-panel" hidden={settingsView !== 'layers'}>
            <div className="badge-editor__group badge-controls">
              {hasVisibleLayers ? <label>Layer
                <select value={editSelected ? selected : ''} onChange={event => setSelected(event.target.value as EditorSelection)}>
                  {!editSelected && <option value="" disabled>Choose a layer</option>}
                  {visibleSide === 'front' && badgeLayers.map(key => <option key={key} value={key}>{badgeLabels[key]}</option>)}
                  {visibleSide === 'back' && (back.text || editingSavedBackText) && <option value="back:message">Saved back text</option>}
                  {layout.textLayers?.filter(layer => layer.side === visibleSide).map(layer =>
                    <option key={layer.id} value={`text:${layer.id}`}>{layer.text.trim().slice(0, 40) || 'Text'}</option>)}
                  {layout.logos?.map((logo, index) => logo.side === visibleSide &&
                    <option key={index} value={`image:${index}`}>{logo.name}</option>)}
                </select>
              </label> : <p>Add text or artwork to this side using the toolbar.</p>}
              {editSelected && selected !== 'qr' && <div className="badge-actions">
                <button type="button" className="badge-editor__tool-button badge-editor__tool-button--delete"
                  disabled={toolsDisabled} onClick={removeSelected}>
                  <span>{builtIn ? (position?.hidden ? 'Show layer' : 'Hide layer') : 'Delete layer'}</span>
                </button>
                {layerText && editableLayer && <button type="button" className="badge-editor__tool-button" aria-pressed={layerText.autoFit ?? false}
                  onClick={() => updateLayer(editableLayer, { autoFit: !layerText.autoFit })}>
                  <span className="badge-editor__tool-icon" aria-hidden="true">↕</span><span>Auto fit</span>
                </button>}
              </div>}
              {editSelected && layerRank >= 0 && layerPeers.length > 1 && <div className="badge-actions">
                <button type="button" className="badge-editor__print-action" disabled={toolsDisabled || layerRank === layerPeers.length - 1}
                  onClick={() => moveSelected(1)}>Move layer forward</button>
                <button type="button" className="badge-editor__print-action" disabled={toolsDisabled || layerRank === 0}
                  onClick={() => moveSelected(-1)}>Move layer backward</button>
              </div>}
              {editingSavedBackText && <label>Text
                <textarea rows={2} maxLength={300} value={back.text} onChange={event => update({ back: { ...back, text: event.target.value } })} />
              </label>}
              {layerText && editableLayer && <label>Text
                <textarea required maxLength={300} rows={2} value={layerText.text} onChange={event => updateLayer(editableLayer, { text: event.target.value })} />
              </label>}
              {position && editSelected && editableLayer && <div className="badge-fields badge-position-fields">
                <DimensionInput label="X position (%)" min={0} max={100} value={position.x} onChange={x => updateLayer(editableLayer, { x })} />
                <DimensionInput label="Y position (%)" min={0} max={100} value={position.y} onChange={y => updateLayer(editableLayer, { y })} />
                <DimensionInput label={selected === 'qr' ? 'QR width (mm)' : 'Text size (mm)'} min={selected === 'qr' ? 18 : 2}
                  max={selected === 'qr' ? 80 : 20} value={position.size} onChange={size => updateLayer(editableLayer, { size })} />
              </div>}
              {layerText && editableLayer && <>
                <div className="badge-fields badge-position-fields">
                  <DimensionInput label="Text box width (mm)" min={3} max={300} value={badgeTextBox(layout, editableLayer, layerText).width}
                    onChange={width => updateLayer(editableLayer, { width })} />
                  <DimensionInput label="Text box height (mm)" min={3} max={300} value={badgeTextBox(layout, editableLayer, layerText).height}
                    onChange={height => updateLayer(editableLayer, { height })} />
                </div>
                <BadgeTextSettings layer={layerText} ink={visibleSide === 'front' ? layout.ink : back.ink}
                  onChange={patch => updateLayer(editableLayer, patch)} canHide={!!customText} />
                <button type="button" className="badge-editor__print-action" disabled={toolsDisabled}
                  onClick={() => updateLayer(editableLayer, { x: 50, align: 'middle' })}>Center on badge</button>
                {customText && <small>Use {'{{serial}}'} for the badge serial.</small>}
              </>}
              {editSelected && selected === 'qr' && <>
                <div className="badge-fields">
                  <label>QR color<input type="color" value={qrStyle.ink} onChange={event => update({ qrStyle: { ...qrStyle, ink: event.target.value } })} /></label>
                  <label>QR background<input type="color" value={qrStyle.paper} onChange={event => update({ qrStyle: { ...qrStyle, paper: event.target.value } })} /></label>
                </div>
                <label className="badge-checkbox"><input type="checkbox" checked={qrStyle.caption} onChange={event => update({ qrStyle: { ...qrStyle, caption: event.target.checked } })} /> Show printed serial</label>
              </>}
              {editSelected && activeImage && <fieldset className="badge-logo-controls">
                <legend>{activeImage.kind === 'event' ? 'Event logo' : activeImage.kind === 'sponsor' ? 'Sponsor logo' : 'Signature'} · {activeImage.name}</legend>
                <div className="badge-fields">
                  <label>Image name<input required maxLength={80} value={activeImage.name} onChange={event => updateLogo(imageIndex, { name: event.target.value })} /></label>
                  {layout.flip && <label>Image side
                    <select value={activeImage.side} onChange={event => {
                      const side = event.target.value === 'back' ? 'back' : 'front';
                      updateLogo(imageIndex, { side });
                      setSide(side);
                    }}>
                      <option value="front">Front</option>
                      <option value="back">Back</option>
                    </select>
                  </label>}
                  <DimensionInput label="Image left (%)" min={0} max={100} value={activeImage.x} onChange={x => updateLogo(imageIndex, { x })} />
                  <DimensionInput label="Image top (%)" min={0} max={100} value={activeImage.y} onChange={y => updateLogo(imageIndex, { y })} />
                  <DimensionInput label="Image width (mm)" min={3} max={300} value={activeImage.width} onChange={width => updateLogo(imageIndex, { width })} />
                  <DimensionInput label="Image height (mm)" min={3} max={300} value={activeImage.height} onChange={height => updateLogo(imageIndex, { height })} />
                  <DimensionInput label="Image opacity (%)" min={0} max={100} value={Math.round((activeImage.opacity ?? 1) * 100)} onChange={opacity => updateLogo(imageIndex, { opacity: opacity / 100 })} />
                </div>
              </fieldset>}
            </div>
          </div>
          <div id="badge-settings-appearance" className="badge-settings-panel" hidden={settingsView !== 'appearance'}>
            {background && <BadgeSettingsSection title="Imported design">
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
                <button type="button" className="badge-editor__text-button" disabled={busy || uploading}
                  onClick={() => updateBackground()}>Remove imported design</button>
            </BadgeSettingsSection>}
            <BadgeSettingsSection title="Theme" initiallyOpen={false}>
              <div className="badge-editor__theme-grid">
                {designThemes.map(theme => <button key={theme.id} type="button" aria-pressed={layout.themeId === theme.id}
                  className="badge-editor__theme-card" onClick={() => update({
                    themeId: theme.id, ink: theme.primary, accent: theme.accent, background: theme.paper, frame: theme.frame,
                    back: { ...back, ink: theme.primary, accent: theme.accent, background: theme.paper },
                  })}>
                  <span className="badge-editor__theme-preview" style={{ background: theme.frame, borderColor: theme.accent }}>
                    <i style={{ background: theme.paper, borderColor: theme.accent }}><b style={{ background: theme.primary }} /><em style={{ background: theme.accent }} /></i>
                  </span>
                  <span>{theme.name}</span>
                </button>)}
              </div>
            </BadgeSettingsSection>
            {visibleSide === 'front' ? <BadgeSettingsSection title="Front colors" initiallyOpen={false}>
              <div className="badge-fields">
                <label>Text color<input type="color" value={layout.ink} onChange={event => update({ ink: event.target.value, themeId: 'custom' })} /></label>
                <label>Accent color<input type="color" value={layout.accent} onChange={event => update({ accent: event.target.value, themeId: 'custom' })} /></label>
                <label>Frame<input type="color" value={layout.frame ?? layout.ink} onChange={event => update({ frame: event.target.value, themeId: 'custom' })} /></label>
                <label>Background<input type="color" value={layout.background} onChange={event => update({ background: event.target.value, themeId: 'custom' })} /></label>
              </div>
            </BadgeSettingsSection> : <BadgeSettingsSection title="Back colors" initiallyOpen={false}>
              <div className="badge-fields">
                <label>Back text color<input type="color" value={back.ink} onChange={event => update({ back: { ...back, ink: event.target.value } })} /></label>
                <label>Back accent color<input type="color" value={back.accent} onChange={event => update({ back: { ...back, accent: event.target.value } })} /></label>
                <label>Back background<input type="color" value={back.background} onChange={event => update({ back: { ...back, background: event.target.value } })} /></label>
              </div>
            </BadgeSettingsSection>}
          </div>
          <div id="badge-settings-print" className="badge-settings-panel" hidden={settingsView !== 'print'}>
            <BadgeSettingsSection title="Badge size and sides">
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
              <label>Top clearance for lanyard holes
                <select value={layout.lanyardClearance ?? ''} onChange={event => {
                  const clearance = Number(event.target.value);
                  update({ lanyardClearance: clearance === 10 || clearance === 12 || clearance === 15 ? clearance : undefined });
                }}>
                  <option value="">None</option>
                  <option value="10">10 mm</option>
                  <option value="12">12 mm</option>
                  <option value="15">15 mm</option>
                </select>
              </label>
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
            </BadgeSettingsSection>
            <BadgeSettingsSection title="Print sheet">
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
              <label className="badge-checkbox"><input type="checkbox" checked={layout.cropMarks} onChange={event => update({ cropMarks: event.target.checked })} /> Crop marks</label>
              <details className="badge-editor__advanced">
                <summary>Advanced print settings</summary>
                <label className="badge-checkbox"><input type="checkbox" checked={layout.bleed ?? false} onChange={event => update(event.target.checked
                  ? { bleed: true, margin: Math.max(6, layout.margin), gap: Math.max(12, layout.gap) } : { bleed: false })} /> 3 mm bleed</label>
              </details>
              <p>{sheet.perSheet > 0 ? `${sheet.columns} × ${sheet.rows} cards per sheet` : 'No cards fit on this sheet.'}</p>
            </BadgeSettingsSection>
          </div>
        </div>
      </aside>
      <div className="badge-editor__footer">
        <p className="badge-editor__canvas-note">Proofs use a sample QR. Generate a batch for assignable badges.</p>
        {error && <div className="badge-editor__notice" role="status">{error}</div>}
      </div>
    </div>
  </form>;
}
