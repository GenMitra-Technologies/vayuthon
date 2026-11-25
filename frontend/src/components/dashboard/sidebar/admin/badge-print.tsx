import { renderToStaticMarkup } from 'react-dom/server';
import QRCode from 'qrcode';
import {
  badgeLayers, badgeSerial, badgeSheet, badgeTokenPrefix,
  type BadgeLayer, type BadgeLayout,
} from '../../../../../../shared/event-badges';

export type PrintableBadge = { serial: number; token: string };
export const sampleBadge: PrintableBadge = { serial: 0, token: '00000000-0000-4000-8000-000000000000' };

export function BadgeArtwork({ layout, badge, selected, startDrag }: {
  layout: BadgeLayout;
  badge: PrintableBadge;
  selected?: BadgeLayer;
  startDrag?: (layer: BadgeLayer, event: React.PointerEvent<SVGGElement>) => void;
}) {
  const { width, height, ink, background, accent, layers } = layout;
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
  return Array.from({ length: Math.ceil(cards.length / perSheet) }, (_, page) => (
    <svg key={page} className="badge-sheet" xmlns="http://www.w3.org/2000/svg" width={`${paperWidth}mm`} height={`${paperHeight}mm`} viewBox={`0 0 ${paperWidth} ${paperHeight}`} fontFamily="Arial, sans-serif">
      {cards.slice(page * perSheet, (page + 1) * perSheet).map((badge, index) => {
        const x = margin + index % columns * (width + gap);
        const y = margin + Math.floor(index / columns) * (height + gap);
        return <g key={badge.serial}>
          <svg x={x} y={y} width={width} height={height} viewBox={`0 0 ${width} ${height}`} overflow="hidden">
            <BadgeArtwork layout={layout} badge={badge} />
          </svg>
          {cropMarks && (markLength > 0
            ? <CropMarks x={x} y={y} width={width} height={height} length={markLength} />
            : <rect x={x} y={y} width={width} height={height} fill="none" stroke="#444" strokeWidth=".18" />)}
        </g>;
      })}
    </svg>
  ));
}

export function prepareBadgePrintFrame() {
  const frame = document.createElement('iframe');
  frame.title = 'Badge print sheets';
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0;pointer-events:none';
  document.body.append(frame);
  return frame;
}

export function printBadgeSheets(frame: HTMLIFrameElement, layout: BadgeLayout, cards: PrintableBadge[], name: string) {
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
  doc.body.innerHTML = renderToStaticMarkup(<PrintSheets layout={layout} cards={cards} />);
  output.addEventListener('afterprint', () => frame.remove(), { once: true });
  output.focus();
  output.print();
}
