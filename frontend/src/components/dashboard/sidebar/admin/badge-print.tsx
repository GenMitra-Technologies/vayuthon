import { renderToStaticMarkup } from 'react-dom/server';
import QRCode from 'qrcode';
import {
  badgeLayers, badgeSerial, badgeSheet, badgeTokenPrefix,
  defaultBadgeBack, type BadgeLayer, type BadgeLayout, type BadgePosition, type BadgeSide,
} from '../../../../../../shared/event-badges';

export type PrintableBadge = { serial: number; token: string };
export const sampleBadge: PrintableBadge = { serial: 0, token: '00000000-0000-4000-8000-000000000000' };

export type BadgeSelection = BadgeLayer | `text:${string}` | `image:${number}`;
export type BadgeResize = { axis: 'width' | 'height' | 'both'; width: number; height: number };
type LayerTools = {
  selected?: BadgeSelection;
  startDrag?: (key: BadgeSelection, event: React.PointerEvent<SVGElement>, resize?: BadgeResize) => void;
};

function LayerOutline({ layer, selected, startDrag, x, y, width, height, textBox = false }: LayerTools & {
  layer: BadgeSelection; x: number; y: number; width: number; height: number; textBox?: boolean;
}) {
  if (!startDrag) return null;
  return <>
    <rect x={x} y={y} width={width} height={height} fill="transparent"
      stroke={selected === layer ? '#f97316' : undefined} strokeWidth=".45" cursor="move"
      onPointerDown={event => startDrag(layer, event)} />
    {selected === layer && <>
      {textBox && <>
        <rect x={x + width - 1.1} y={y + height / 2 - 1.1} width="2.2" height="2.2"
          fill="#fff" stroke="#f97316" strokeWidth=".4" cursor="ew-resize" aria-label="Resize text box width"
          onPointerDown={event => startDrag(layer, event, { axis: 'width', width, height })} />
        <rect x={x + width / 2 - 1.1} y={y + height - 1.1} width="2.2" height="2.2"
          fill="#fff" stroke="#f97316" strokeWidth=".4" cursor="ns-resize" aria-label="Resize text box height"
          onPointerDown={event => startDrag(layer, event, { axis: 'height', width, height })} />
      </>}
      <rect x={x + width - 1.1} y={y + height - 1.1} width="2.2" height="2.2"
        fill="#fff" stroke="#f97316" strokeWidth=".4" cursor="nwse-resize" aria-label="Resize selected badge layer"
        onPointerDown={event => startDrag(layer, event, { axis: 'both', width, height })} />
    </>}
  </>;
}

function BadgeLogos({ layout, side, ...tools }: LayerTools & { layout: BadgeLayout; side: BadgeSide }) {
  return layout.logos?.map((logo, index) => {
    if (logo.side !== side) return null;
    const box = { x: layout.width * logo.x / 100, y: layout.height * logo.y / 100, width: logo.width, height: logo.height };
    return <g key={index}>
      <image href={logo.source} opacity={logo.opacity} {...box} />
      <LayerOutline layer={`image:${index}`} {...box} {...tools} />
    </g>;
  });
}

function wrapBadgeText(text: string, limit: number) {
  return text.split('\n').flatMap(paragraph => {
    const lines: string[] = [];
    while (paragraph.length > limit) {
      const split = paragraph.lastIndexOf(' ', limit) > 0 ? paragraph.lastIndexOf(' ', limit) : limit;
      lines.push(paragraph.slice(0, split));
      paragraph = paragraph.slice(split).trimStart();
    }
    return [...lines, paragraph];
  });
}

export function badgeTextBox(layout: BadgeLayout, key: BadgeSelection, layer: BadgePosition) {
  const x = layout.width * layer.x / 100;
  const field = key === 'name' || key === 'team' || key === 'affiliation';
  const qr = layout.layers.qr;
  const fieldEnd = qr.x >= 70 ? layout.width * qr.x / 100 - qr.size / 2 - 3 : layout.width - 5;
  return {
    width: layer.width ?? Math.max(field ? 1 : 3, (field ? fieldEnd : layout.width - 3) - x),
    height: layer.height ?? layer.size + (field ? 5 : 2),
  };
}

function TextLayer({ layout, layer, layerKey, ink, badge, field = false, ...tools }: LayerTools & {
  layout: BadgeLayout; layer: BadgePosition; layerKey: BadgeSelection; ink: string; badge: PrintableBadge; field?: boolean;
}) {
  if (layer.hidden) return null;
  const x = layout.width * layer.x / 100;
  const y = layout.height * layer.y / 100;
  const align = layer.align ?? 'start';
  const { width, height: allottedHeight } = badgeTextBox(layout, layerKey, layer);
  const lineHeight = layer.lineHeight ?? layer.size * 1.25;
  const left = align === 'middle' ? x - width / 2 : align === 'end' ? x - width : x;
  const text = layer.text.replace(/\{\{\s*serial\s*\}\}/gi, badge.serial ? badgeSerial(badge.serial) : 'PREVIEW');
  const wraps = layer.width !== undefined || layer.autoFit;
  const lines = wraps ? wrapBadgeText(text, Math.max(1, Math.floor(width / Math.max(.5, layer.size * .58 + (layer.letterSpacing ?? 0))))) : [text];
  const bottomPadding = field ? 5 : 2;
  const height = layer.autoFit
    ? Math.max(allottedHeight, (lines.length - 1) * lineHeight + layer.size + bottomPadding)
    : allottedHeight;
  const visibleLines = lines.slice(0, Math.max(1, 1 + Math.floor((height - layer.size - (field ? 5 : 0)) / lineHeight)));
  const writingLine = y + Math.max(4, height - layer.size - 1);
  return <g transform={layer.rotation ? `rotate(${layer.rotation} ${x} ${y})` : undefined}>
    <g opacity={layer.opacity}>
      <text x={x} y={y} fontSize={layer.size} fontFamily={layer.font} textAnchor={align}
        fontWeight={layer.bold === false ? '400' : '700'} fontStyle={layer.italic ? 'italic' : undefined}
        letterSpacing={layer.letterSpacing} fill={layer.color ?? ink}>
        {visibleLines.length === 1 ? visibleLines[0] : visibleLines.map((line, index) =>
          <tspan key={index} x={x} dy={index ? lineHeight : 0}>{line}</tspan>)}
      </text>
      {field && <line x1={left} x2={left + width} y1={writingLine} y2={writingLine} stroke={layer.color ?? ink} strokeWidth=".25" />}
    </g>
    <LayerOutline layer={layerKey} textBox {...tools} x={left} y={y - layer.size} width={width} height={height} />
  </g>;
}

function ImportedBadgeDesign({ layout, side }: { layout: BadgeLayout; side: BadgeSide }) {
  const artwork = layout.artwork?.[side];
  if (!artwork) return null;
  return <image href={artwork.source}
    x={layout.width * artwork.x / 100} y={layout.height * artwork.y / 100}
    width={layout.width * artwork.width / 100} height={layout.height * artwork.height / 100}
    opacity={artwork.opacity} preserveAspectRatio={artwork.mode === 'template' ? 'xMidYMid slice' : 'xMidYMid meet'} />;
}

export function BadgeArtwork({ layout, badge, side = 'front', ...tools }: {
  layout: BadgeLayout;
  badge: PrintableBadge;
  side?: BadgeSide;
} & LayerTools) {
  const { width, height, ink, background, accent, layers } = layout;
  const extraText = layout.textLayers?.filter(layer => layer.side === side).map(layer =>
    <TextLayer key={layer.id} layout={layout} badge={badge} layer={layer} layerKey={`text:${layer.id}`} ink={side === 'front' ? ink : (layout.back ?? defaultBadgeBack).ink} {...tools} />);
  const border = layout.frame && <rect x=".4" y=".4" width={width - .8} height={height - .8} rx=".4" stroke={layout.frame} strokeWidth=".8" fill="none" pointerEvents="none" />;
  if (side === 'back') {
    const back = layout.back ?? defaultBadgeBack;
    const lines = wrapBadgeText(back.text, Math.max(10, Math.floor((width - 10) / 1.7)));
    const lineHeight = Math.min(4.4, (height - 8) / lines.length);
    return <>
      <rect width={width} height={height} fill={back.background} />
      <rect width={width} height={2} fill={back.accent} />
      <ImportedBadgeDesign layout={layout} side="back" />
      <text x={width / 2} y={height / 2 - (lines.length - 1) * lineHeight / 2}
        fontSize={lineHeight * 3 / 4.4} fill={back.ink} textAnchor="middle">
        {lines.map((line, index) => <tspan key={index} x={width / 2} dy={index ? lineHeight : 0}>{line}</tspan>)}
      </text>
      <BadgeLogos layout={layout} side="back" {...tools} />
      {extraText}
      {border}
    </>;
  }
  const qr = QRCode.create(badgeTokenPrefix + badge.token, { errorCorrectionLevel: 'M' }).modules;
  const path: string[] = [];
  for (let row = 0; row < qr.size; row++) {
    for (let column = 0; column < qr.size; column++) {
      if (qr.get(row, column)) path.push(`M${column + 4} ${row + 4}h1v1h-1z`);
    }
  }
  const qrUnits = qr.size + 8;
  const qrX = width * layers.qr.x / 100;
  const qrY = height * layers.qr.y / 100;
  const qrSize = layers.qr.size;

  return <>
    <rect width={width} height={height} fill={background} />
    <rect width={width} height={2} fill={accent} />
    <ImportedBadgeDesign layout={layout} side="front" />
    <BadgeLogos layout={layout} side="front" {...tools} />
    {(layout.layerOrder ?? badgeLayers.filter(key => key !== 'qr')).map(key =>
      <TextLayer key={key} layout={layout} badge={badge} layer={layers[key]} layerKey={key} ink={ink}
        field={key !== 'title'} {...tools} />)}
    {extraText}
    <g transform={`translate(${qrX - qrSize / 2} ${qrY - qrSize / 2}) scale(${qrSize / qrUnits})`}>
      <rect width={qrUnits} height={qrUnits} fill={layout.qrStyle?.paper ?? '#ffffff'} />
      <path d={path.join('')} fill={layout.qrStyle?.ink ?? '#000000'} shapeRendering="crispEdges" />
    </g>
    {layout.qrStyle?.caption !== false && <text x={qrX} y={qrY + qrSize / 2 + 4} textAnchor="middle" fontSize="2.8" fill={ink}>
      {badge.serial ? badgeSerial(badge.serial) : 'PREVIEW'}
    </text>}
    <LayerOutline layer="qr" {...tools} x={qrX - qrSize / 2} y={qrY - qrSize / 2} width={qrSize} height={qrSize} />
    {border}
  </>;
}

function CropMarks({ x, y, width, height, length, inset = 0 }: { x: number; y: number; width: number; height: number; length: number; inset?: number }) {
  const path = [-1, 1].flatMap(horizontal => [-1, 1].map(vertical => {
    const cornerX = horizontal < 0 ? x : x + width;
    const cornerY = vertical < 0 ? y : y + height;
    return `M${cornerX + horizontal * length} ${cornerY}h${-horizontal * (length - inset)}M${cornerX} ${cornerY + vertical * length}v${-vertical * (length - inset)}`;
  })).join('');
  return <path d={path} fill="none" stroke="#444" strokeWidth=".18" />;
}

function PrintSheets({ layout, cards }: { layout: BadgeLayout; cards: PrintableBadge[] }) {
  const { columns, perSheet } = badgeSheet(layout);
  const { width, height, paperWidth, paperHeight, margin, gap, cropMarks } = layout;
  const markLength = Math.min(layout.bleed ? 6 : 3, margin, gap / 2);
  const sides: BadgeSide[] = layout.flip ? ['front', 'back'] : ['front'];
  const mirrorColumns = (layout.flip !== 'short-edge') === (paperHeight >= paperWidth);
  return Array.from({ length: Math.ceil(cards.length / perSheet) }, (_, page) =>
    sides.map(side => (
      <svg key={`${page}-${side}`} data-side={side} className="badge-sheet" xmlns="http://www.w3.org/2000/svg" width={`${paperWidth}mm`} height={`${paperHeight}mm`} viewBox={`0 0 ${paperWidth} ${paperHeight}`} fontFamily="Arial, sans-serif">
        {cards.slice(page * perSheet, (page + 1) * perSheet).map((badge, index) => {
          const frontX = margin + index % columns * (width + gap);
          const frontY = margin + Math.floor(index / columns) * (height + gap);
          const x = side === 'back' && mirrorColumns ? paperWidth - frontX - width : frontX;
          const y = side === 'back' && !mirrorColumns ? paperHeight - frontY - height : frontY;
          return <g key={badge.serial}>
            {layout.bleed && <rect x={x - 3} y={y - 3} width={width + 6} height={height + 6}
              fill={layout.frame ?? (side === 'back' ? layout.back?.background ?? defaultBadgeBack.background : layout.background)} />}
            <svg x={x} y={y} width={width} height={height} viewBox={`0 0 ${width} ${height}`} overflow="hidden">
              <BadgeArtwork layout={layout} badge={badge} side={side} />
            </svg>
            {cropMarks && (markLength > (layout.bleed ? 3 : 0)
              ? <CropMarks x={x} y={y} width={width} height={height} length={markLength} inset={layout.bleed ? 3 : 0} />
              : layout.bleed ? null : <rect x={x} y={y} width={width} height={height} fill="none" stroke="#444" strokeWidth=".18" />)}
          </g>;
        })}
      </svg>
    )),
  );
}

export function prepareBadgePrintFrame() {
  const frame = document.createElement('iframe');
  frame.title = 'Badge print sheets';
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0;pointer-events:none';
  document.body.append(frame);
  return frame;
}

export async function printBadgeSheets(frame: HTMLIFrameElement, layout: BadgeLayout, cards: PrintableBadge[], name: string) {
  const { contentWindow: output, contentDocument: doc } = frame;
  if (!output || !doc || !cards.length || !badgeSheet(layout).perSheet) throw new Error('Could not open the badge print layout.');
  const style = doc.createElement('style');
  style.textContent = `
    @page { size: ${layout.paperWidth}mm ${layout.paperHeight}mm; margin: 0; }
    html, body { margin: 0; padding: 0; }
    .badge-sheet { display: block; break-after: page; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
    .badge-sheet:last-child { break-after: auto; }
  `;
  doc.title = name;
  doc.head.append(style);
  const urls = new Map<string, string>();
  const release = () => {
    urls.forEach(url => URL.revokeObjectURL(url));
    frame.remove();
  };
  try {
    const sources = [
      ...(layout.logos ?? []).filter(logo => logo.side === 'front' || layout.flip),
      layout.artwork?.front,
      layout.flip ? layout.artwork?.back : undefined,
    ];
    await Promise.all(sources.map(async artwork => {
      if (!artwork || urls.has(artwork.source)) return;
      const [header, encoded] = artwork.source.split(',');
      const bytes = Uint8Array.from(atob(encoded), char => char.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bytes], { type: header.slice(5, -7) }));
      urls.set(artwork.source, url);
      const image = new Image();
      image.src = url;
      await image.decode();
    }));
    const printSource = <T extends { source: string },>(artwork: T): T =>
      ({ ...artwork, source: urls.get(artwork.source) ?? artwork.source });
    const { front, back } = layout.artwork ?? {};
    const printLayout = {
      ...layout,
      logos: layout.logos?.map(printSource),
      artwork: {
        front: front && printSource(front),
        back: back && printSource(back),
      },
    };
    doc.body.innerHTML = renderToStaticMarkup(<PrintSheets layout={printLayout} cards={cards} />);
    output.addEventListener('afterprint', release, { once: true });
    output.focus();
    output.print();
  } catch (error) {
    release();
    throw error;
  }
}
