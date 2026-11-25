import { renderToStaticMarkup } from 'react-dom/server';
import QRCode from 'qrcode';
import {
  badgeLayers, badgeSerial, badgeSheet, badgeTokenPrefix,
  defaultBadgeBack, type BadgeLayer, type BadgeLayout, type BadgeSide,
} from '../../../../../../shared/event-badges';

export type PrintableBadge = { serial: number; token: string };
export const sampleBadge: PrintableBadge = { serial: 0, token: '00000000-0000-4000-8000-000000000000' };

function BadgeLogos({ layout, side }: { layout: BadgeLayout; side: BadgeSide }) {
  return layout.logos?.map((logo, index) => logo.side === side && (
    <image key={index} href={logo.source} x={layout.width * logo.x / 100}
      y={layout.height * logo.y / 100} width={logo.width} height={logo.height} />
  ));
}

function ImportedBadgeDesign({ layout, side }: { layout: BadgeLayout; side: BadgeSide }) {
  const artwork = layout.artwork?.[side];
  if (!artwork) return null;
  return <image href={artwork.source}
    x={layout.width * artwork.x / 100} y={layout.height * artwork.y / 100}
    width={layout.width * artwork.width / 100} height={layout.height * artwork.height / 100}
    opacity={artwork.opacity} preserveAspectRatio={artwork.mode === 'template' ? 'xMidYMid slice' : 'xMidYMid meet'} />;
}

export function BadgeArtwork({ layout, badge, side = 'front', selected, startDrag }: {
  layout: BadgeLayout;
  badge: PrintableBadge;
  side?: BadgeSide;
  selected?: BadgeLayer;
  startDrag?: (layer: BadgeLayer, event: React.PointerEvent<SVGGElement>) => void;
}) {
  const { width, height, ink, background, accent, layers } = layout;
  if (side === 'back') {
    const back = layout.back ?? defaultBadgeBack;
    const lines = back.text.split('\n').flatMap(line => {
      const maxChars = Math.max(10, Math.floor((width - 10) / 1.7));
      const wrapped: string[] = [];
      while (line.length > maxChars) {
        const split = Math.max(line.lastIndexOf(' ', maxChars), 0) || maxChars;
        wrapped.push(line.slice(0, split));
        line = line.slice(split).trimStart();
      }
      return [...wrapped, line];
    });
    const lineHeight = Math.min(4.4, (height - 8) / lines.length);
    return <>
      <rect width={width} height={height} fill={back.background} />
      <rect width={width} height={2} fill={back.accent} />
      <ImportedBadgeDesign layout={layout} side="back" />
      <text x={width / 2} y={height / 2 - (lines.length - 1) * lineHeight / 2}
        fontSize={lineHeight * 3 / 4.4} fill={back.ink} textAnchor="middle">
        {lines.map((line, index) => <tspan key={index} x={width / 2} dy={index ? lineHeight : 0}>{line}</tspan>)}
      </text>
      <BadgeLogos layout={layout} side="back" />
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
  const fieldEnd = layers.qr.x >= 70 ? qrX - qrSize / 2 - 3 : width - 5;

  return <>
    <rect width={width} height={height} fill={background} />
    <rect width={width} height={2} fill={accent} />
    <ImportedBadgeDesign layout={layout} side="front" />
    <BadgeLogos layout={layout} side="front" />
    {badgeLayers.map(key => {
      const layer = layers[key];
      const x = width * layer.x / 100;
      const y = height * layer.y / 100;
      const isField = key !== 'title' && key !== 'qr';
      const end = Math.max(x + 1, fieldEnd);
      return <g key={key} onPointerDown={startDrag ? event => startDrag(key, event) : undefined} style={{ cursor: startDrag ? 'move' : undefined }}>
        {key === 'qr' ? <>
          <g transform={`translate(${qrX - qrSize / 2} ${qrY - qrSize / 2}) scale(${qrSize / qrUnits})`}>
            <rect width={qrUnits} height={qrUnits} fill="#fff" />
            <path d={path.join('')} fill="#000" shapeRendering="crispEdges" />
          </g>
          <text x={qrX} y={qrY + qrSize / 2 + 4} textAnchor="middle" fontSize="2.8" fill={ink}>{badge.serial ? badgeSerial(badge.serial) : 'PREVIEW'}</text>
        </> : <>
          {startDrag && <rect x={x - 1} y={y - layer.size} width={Math.max(1, (isField ? end : width - 3) - x + 1)} height={layer.size + (isField ? 5 : 2)} fill="transparent" />}
          <text x={x} y={y} fontSize={layer.size} fontWeight="700" fill={ink}>{layer.text}</text>
          {isField && <line x1={x} x2={end} y1={y + 4} y2={y + 4} stroke={ink} strokeWidth=".25" />}
        </>}
        {selected === key && <rect
          x={key === 'qr' ? qrX - qrSize / 2 : x - 1}
          y={key === 'qr' ? qrY - qrSize / 2 : y - layer.size}
          width={key === 'qr' ? qrSize : Math.max(1, (isField ? end : width - 3) - x + 1)}
          height={key === 'qr' ? qrSize + 5 : layer.size + (isField ? 5 : 2)}
          fill="none" stroke="#2563eb" strokeWidth=".45" strokeDasharray="1 1" pointerEvents="none"
        />}
      </g>;
    })}
  </>;
}

function CropMarks({ x, y, width, height, length }: { x: number; y: number; width: number; height: number; length: number }) {
  const path = [-1, 1].flatMap(horizontal => [-1, 1].map(vertical => {
    const cornerX = horizontal < 0 ? x : x + width;
    const cornerY = vertical < 0 ? y : y + height;
    return `M${cornerX + horizontal * length} ${cornerY}h${-horizontal * length}M${cornerX} ${cornerY + vertical * length}v${-vertical * length}`;
  })).join('');
  return <path d={path} fill="none" stroke="#444" strokeWidth=".18" />;
}

function PrintSheets({ layout, cards }: { layout: BadgeLayout; cards: PrintableBadge[] }) {
  const { columns, perSheet } = badgeSheet(layout);
  const { width, height, paperWidth, paperHeight, margin, gap, cropMarks } = layout;
  const markLength = Math.min(3, margin, gap / 2);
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
            <svg x={x} y={y} width={width} height={height} viewBox={`0 0 ${width} ${height}`} overflow="hidden">
              <BadgeArtwork layout={layout} badge={badge} side={side} />
            </svg>
            {cropMarks && (markLength > 0
              ? <CropMarks x={x} y={y} width={width} height={height} length={markLength} />
              : <rect x={x} y={y} width={width} height={height} fill="none" stroke="#444" strokeWidth=".18" />)}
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
