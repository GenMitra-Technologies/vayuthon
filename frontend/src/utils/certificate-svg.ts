import QRCode from 'qrcode';

export interface ProgramCertificateDesign {
  title: string;
  subtitle: string;
  description: string;
  theme: 'classic' | 'academic' | 'professional';
  reference?: string;
  layout?: CertificateTemplate;
  has_layout?: boolean;
}

export interface CertificateData {
  id: string;
  recipient_name?: string | null;
  squad_name?: string | null;
  track?: string | null;
  award_title?: string | null;
  edition_slug?: string | null;
  issued_at?: string | null;
  role?: 'winner' | 'participant' | string | null;
  certificate_type?: 'participant' | 'winner' | 'special_award' | 'custom';
  program_design?: ProgramCertificateDesign;
}

export interface CertificateTemplate {
  title: string;
  subtitle: string;
  description: string;
  issuer: string;
  primary: string;
  accent: string;
  paper: string;
  frame?: string;
  themeId?: string;
  borderStyle?: 'double' | 'single' | 'minimal';
  backgroundImage?: string;
  backgroundMode?: 'overlay' | 'template';
  backgroundImageRect?: { x: number; y: number; width: number; height: number; opacity: number };
  images?: Array<{ key: string; label: string; kind: 'logo' | 'sponsor' | 'signature'; src: string; x: number; y: number; width: number; height: number; opacity: number }>;
  qrCode?: { enabled: boolean; x: number; y: number; size: number; color: string; background: string; caption: boolean };
  elements: Array<{ key: string; text?: string; x: number; y: number; size: number; width?: number; height?: number; autoExpand?: boolean; align: 'start' | 'middle' | 'end'; color?: string; fontFamily?: string; weight?: '400' | '700'; italic?: boolean; rotation?: number; letterSpacing?: number; lineHeight?: number; opacity?: number }>;
}

export interface CertificateTemplateSet {
  participant: CertificateTemplate;
  winner: CertificateTemplate;
  special_award?: CertificateTemplate;
}

// The built-in design is appropriate only when the server confirms no custom design.
export async function loadCertificateTemplate(url: string, signal?: AbortSignal): Promise<CertificateTemplate | CertificateTemplateSet | undefined> {
  const response = await fetch(url, { signal, cache: 'no-store' });
  if (!response.ok) throw new Error('Certificate design unavailable.');
  const data = await response.json();
  if (data?.success !== true || !data.config || typeof data.config !== 'object' || Array.isArray(data.config)) {
    throw new Error('Certificate design unavailable.');
  }
  const template = data.config.certificateTemplate;
  if (template == null) return undefined;
  const hasElements = (value: any) => value && typeof value === 'object' && Array.isArray(value.elements);
  if (hasElements(template) || (hasElements(template.participant) && hasElements(template.winner))) return template;
  throw new Error('Certificate design unavailable.');
}

// Keep embedded artwork out of certificate lists and ordinary verification responses.
export async function loadIssuedProgramDesign(apiRoot: string, id: string, summary?: ProgramCertificateDesign) {
  if (!summary?.has_layout) return summary;
  const response = await fetch(`${apiRoot}/content/verify/${encodeURIComponent(id)}?design=1`, { cache: 'no-store' });
  const data = await response.json();
  const design = data.credential?.program_design;
  if (!response.ok || data.success !== true || data.credential?.valid !== true || !Array.isArray(design?.layout?.elements)) {
    throw new Error('Could not load this certificate design.');
  }
  return design as ProgramCertificateDesign;
}

export interface CertificateExportOptions {
  printReady?: boolean;
  /** Shared preprint artwork without per-sheet or recipient fields. */
  blankPrint?: boolean;
  /** Transparent QR/ID layer for one unassigned sheet, in artwork coordinates. */
  printOverlay?: boolean;
  bleed?: boolean;
  cropMarks?: boolean;
  colorMode?: 'rgb' | 'cmyk';
}

export function resolveCertificateTemplate(template: CertificateTemplate | CertificateTemplateSet | undefined, role?: string | null): CertificateTemplate | undefined {
  if (!template) return undefined;
  if ('participant' in template && 'winner' in template) {
    if (role === 'special_award') return template.special_award ?? specialAwardTemplate(template.winner);
    return template[role === 'winner' ? 'winner' : 'participant'];
  }
  if (role === 'special_award') return specialAwardTemplate(template);
  if (role === 'winner') return {
    ...template,
    title: 'Certificate of Achievement',
    subtitle: 'AWARDED FOR OUTSTANDING PERFORMANCE',
    description: 'In recognition of an exceptional solution and a top-place finish at VAYUTHON.',
    elements: template.elements.map(item => item.key === 'title'
      ? { ...item, text: 'Certificate of Achievement' }
      : item.key === 'subtitle' ? { ...item, text: 'AWARDED FOR OUTSTANDING PERFORMANCE' }
        : item.key === 'description' ? { ...item, text: 'In recognition of an exceptional solution and a top-place finish at VAYUTHON.' } : item),
  };
  return template;
}

export const defaultCertificateTemplate: CertificateTemplate = {
  title: 'Certificate of Participation', subtitle: 'PROUDLY PRESENTED TO',
  description: 'For creativity, collaboration, and engineering excellence at the 24-hour build sprint.',
  issuer: 'GenMitra Innovations LLP', primary: '#14243a', accent: '#a9823e', paper: '#fffefa', frame: '#101d30', themeId: 'vayuthon-classic', borderStyle: 'double',
  elements: [
    { key: 'brand', text: 'VAYUTHON', x: 600, y: 177, size: 27, width: 900, height: 42, align: 'middle', weight: '700' },
    { key: 'edition', text: 'OPEN INNOVATION HACKATHON · {{edition}}', x: 600, y: 202, size: 10, width: 1000, height: 28, align: 'middle', weight: '700' },
    { key: 'title', text: 'Certificate of Participation', x: 600, y: 278, size: 25, width: 900, height: 56, align: 'middle', italic: true },
    { key: 'subtitle', text: 'PROUDLY PRESENTED TO', x: 600, y: 322, size: 11, width: 1000, height: 32, align: 'middle', weight: '700' },
    { key: 'name', text: '{{name}}', x: 600, y: 395, size: 56, width: 1000, height: 65, align: 'middle', weight: '700' },
    { key: 'award', text: '{{award}}', x: 600, y: 459, size: 20, width: 900, height: 55, align: 'middle', weight: '700' },
    { key: 'description', text: 'For creativity, collaboration, and engineering excellence at the 24-hour build sprint.', x: 600, y: 496, size: 13, width: 720, height: 58, align: 'middle' },
    { key: 'issuer', text: 'GenMitra Innovations LLP', x: 600, y: 660, size: 16, width: 700, height: 48, align: 'middle', italic: true },
    { key: 'id', text: 'CREDENTIAL ID · {{id}}', x: 600, y: 755, size: 10, width: 1000, height: 26, align: 'middle' },
    { key: 'verify', text: 'Verify this certificate at {{verifyUrl}}', x: 600, y: 779, size: 10, width: 1100, height: 26, align: 'middle' },
  ],
};

export function specialAwardTemplate(base: CertificateTemplate): CertificateTemplate {
  const copy: Record<string, string> = {
    title: 'Certificate of Special Recognition',
    subtitle: 'AWARDED FOR A SPECIAL ACHIEVEMENT',
    description: 'In recognition of a special award earned at VAYUTHON.',
  };
  return { ...base, title: copy.title, subtitle: copy.subtitle, description: copy.description,
    elements: base.elements.map(item => item.key in copy ? { ...item, text: copy[item.key] } : item) };
}

export function programCertificateTemplate(design: ProgramCertificateDesign): CertificateTemplate {
  if (design.layout) return design.layout;
  const palettes = {
    classic: { primary: '#14243a', accent: '#a9823e', paper: '#fffefa', frame: '#101d30' },
    academic: { primary: '#163d33', accent: '#2c786c', paper: '#f7fcfa', frame: '#163d33' },
    professional: { primary: '#182a49', accent: '#365fa7', paper: '#f7faff', frame: '#182a49' },
  } as const;
  const values: Record<string, string> = {
    brand: 'GENMITRA', edition: design.reference || 'OFFICIAL PROGRAMME CERTIFICATE',
    title: design.title, subtitle: design.subtitle, description: design.description,
  };
  return { ...defaultCertificateTemplate, ...(palettes[design.theme] ?? palettes.classic),
    title: design.title, subtitle: design.subtitle, description: design.description,
    elements: defaultCertificateTemplate.elements.map(item => Object.hasOwn(values, item.key) ? { ...item, text: values[item.key] } : item),
  };
}

const xmlEntities: Record<string, string> = {
  '<': '&lt;',
  '>': '&gt;',
  '&': '&amp;',
  '"': '&quot;',
  "'": '&apos;',
};
const escapeXml = (value: unknown) => String(value ?? '').replace(/[<>&"']/g, (character) => xmlEntities[character]);

const fitNameSize = (name: string) => name.length > 42 ? 38 : name.length > 30 ? 46 : 56;

function wrapCertificateText(value: string, width: number, fontSize: number) {
  const maxChars = Math.max(1, Math.floor(width / Math.max(4, fontSize * 0.56)));
  const lines: string[] = [];
  for (const paragraph of value.split('\n')) {
    let line = '';
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      if (word.length > maxChars) {
        if (line) { lines.push(line); line = ''; }
        for (let index = 0; index < word.length; index += maxChars) lines.push(word.slice(index, index + maxChars));
        continue;
      }
      if (line && `${line} ${word}`.length > maxChars) { lines.push(line); line = word; }
      else line = line ? `${line} ${word}` : word;
    }
    lines.push(line);
  }
  return lines.length ? lines : [''];
}

function anchorWidth(align: 'start' | 'middle' | 'end', x: number) {
  if (align === 'start') return Math.max(1, 1160 - x);
  if (align === 'end') return Math.max(1, x - 40);
  return Math.max(1, Math.min(x - 40, 1160 - x) * 2);
}

export function certificateLayerBox(item: CertificateTemplate['elements'][number], text = item.text || '') {
  const x = Math.max(30, Math.min(1170, item.x));
  const safeY = Math.max(50, Math.min(805, item.y));
  const width = Math.min(item.width || 1100, anchorWidth(item.align, x));
  const top = Math.max(40, safeY - item.size);
  const lineHeight = item.lineHeight || item.size * 1.2;
  const lineCount = wrapCertificateText(text, width, item.size).length;
  const contentHeight = Math.max(item.height || Math.max(44, item.size * 3), lineCount * lineHeight + 4);
  const height = Math.min(item.autoExpand ? contentHeight : (item.height || Math.max(44, item.size * 3)), Math.max(1, 810 - top));
  return { x: item.align === 'middle' ? x - width / 2 : item.align === 'end' ? x - width : x, y: top, width, height };
}

function prepareCertificateExport(svg: string, template: CertificateTemplate | undefined, options?: CertificateExportOptions) {
  if (!options?.printReady) return svg;
  const bleed = !!options.bleed;
  const cropMarks = !!options.cropMarks;
  const pad = cropMarks ? 40 : (bleed ? 12 : 0);
  const viewX = -pad; const viewY = -pad;
  const viewWidth = 1200 + pad * 2; const viewHeight = 850 + pad * 2;
  const width = Math.round(viewWidth * (3508 / 1200));
  const height = Math.round(viewHeight * (2480 / 850));
  const frame = template?.frame || '#101d30';
  const bleedRect = bleed ? `<rect x="-12" y="-12" width="1224" height="874" fill="${escapeXml(frame)}"/>` : '';
  const marks = cropMarks ? [
    `M-32 0h20 M-32 850h20 M1200 0h20 M1200 850h20`,
    `M0 -32v20 M1200 -32v20 M0 850v20 M1200 850v20`,
  ].map(d => `<path d="${d}" stroke="#111827" stroke-width="1" fill="none"/>`).join('') : '';
  const inner = svg.replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
  const prepared = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${viewX} ${viewY} ${viewWidth} ${viewHeight}" role="img"><rect x="${viewX}" y="${viewY}" width="${viewWidth}" height="${viewHeight}" fill="#ffffff"/>${bleedRect}<g>${inner}</g>${marks}</svg>`;
  return options.colorMode === 'cmyk' ? svgWithCmykColors(prepared) : prepared;
}

export function svgWithCmykColors(svg: string) {
  return svg.replace(/<[a-z][^<>]*>/gi, tag => {
    const declarations: string[] = [];
    for (const [, property, hex] of tag.matchAll(/\b(fill|stroke|stop-color|flood-color|lighting-color|color)="(#[0-9a-f]{6})"/gi)) {
      const red = parseInt(hex.slice(1, 3), 16) / 255;
      const green = parseInt(hex.slice(3, 5), 16) / 255;
      const blue = parseInt(hex.slice(5, 7), 16) / 255;
      const black = 1 - Math.max(red, green, blue);
      const cyan = black === 1 ? 0 : (1 - red - black) / (1 - black);
      const magenta = black === 1 ? 0 : (1 - green - black) / (1 - black);
      const yellow = black === 1 ? 0 : (1 - blue - black) / (1 - black);
      const deviceColor = `device-cmyk(${[cyan, magenta, yellow, black].map(value => Math.max(0, Math.min(1, value)).toFixed(4)).join(' ')})`;
      declarations.push(`${property}:${deviceColor}`);
    }
    if (!declarations.length) return tag;
    const styles = declarations.join(';');
    if (/\sstyle="/i.test(tag)) return tag.replace(/(\sstyle=")([^"]*)"/i, `$1$2;${styles}"`);
    return tag.replace(/(\s*\/?>)$/, ` style="${styles}"$1`);
  });
}

export function createCertificateSvg(credential: CertificateData, verifyUrl: string, template?: CertificateTemplate | CertificateTemplateSet, exportOptions?: CertificateExportOptions) {
  const kind = credential.certificate_type ?? credential.role;
  template = kind === 'custom' && credential.program_design ? programCertificateTemplate(credential.program_design)
    : resolveCertificateTemplate(template || (credential.certificate_type ? defaultCertificateTemplate : undefined), kind);
  const printOverlay = exportOptions?.printOverlay === true;
  const blankPrint = exportOptions?.blankPrint === true || printOverlay;
  if (template && blankPrint && !printOverlay) template = { ...template, qrCode: undefined };
  if (template && (!blankPrint || printOverlay) && credential.certificate_type && !template.qrCode?.enabled) {
    template = { ...template, qrCode: { enabled: true, x: 1036, y: 654, size: 76, color: '#0B0F19', background: '#FFFFFF', caption: false } };
  }
  const edition = credential.edition_slug || '2026';
  const name = blankPrint ? '' : credential.recipient_name || 'VAYUTHON Builder';
  const award = blankPrint ? '' : credential.award_title || 'Official Participant & Solution Builder';
  const certificateTitle = credential.role === 'winner' ? 'Certificate of Achievement' : 'Certificate of Participation';
  const certificateDescription = credential.role === 'winner'
    ? 'In recognition of an exceptional solution and a top-place finish at VAYUTHON.'
    : 'For creativity, collaboration, and engineering excellence at the 24-hour build sprint.';
  const track = blankPrint ? '' : credential.track || 'Open Innovation';
  const squad = credential.squad_name;
  const issuedDate = blankPrint ? '' : credential.issued_at
    ? new Date(credential.issued_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })
    : 'December 2026';
  const groupLine = squad ? `SQUAD  ·  ${squad}     /     TRACK  ·  ${track}` : `TRACK  ·  ${track}`;
  const baseOrigin = typeof window !== 'undefined' ? window.location.origin : 'https://vayuthon.in';
  let resolvedVerifyUrl = verifyUrl;
  try { resolvedVerifyUrl = new URL(verifyUrl, baseOrigin).toString(); } catch { /* Keep the supplied URL if it cannot be normalized. */ }

  if (template) {
    const sourceLayout = template.elements?.length ? template.elements : defaultCertificateTemplate.elements;
    const hasPrintId = (item: CertificateTemplate['elements'][number]) =>
      /\{\{\s*id\s*\}\}/i.test(item.text ?? (item.key === 'id' ? '{{id}}' : ''));
    const layout = printOverlay
      ? sourceLayout.filter(item => hasPrintId(item) && (item.opacity ?? 1) > 0).flatMap(item => {
        // Printed codes are longer than preview IDs. Fit the complete visible code, not an ellipsis.
        const box = certificateLayerBox(item);
        const text = (item.text ?? '{{id}}').replace(/\{\{\s*id\s*\}\}/gi, credential.id);
        if (text.includes('\n') || !text.length) return [];
        const size = Math.min(item.size, Math.floor(box.width / (text.length * 0.64 + 1)),
          Math.floor(box.height / 1.2));
        return size >= 8 ? [{ ...item, text, fontFamily: 'Courier New', size, letterSpacing: 0, lineHeight: size * 1.2 }] : [];
      })
      : blankPrint ? sourceLayout.filter(item => !hasPrintId(item)) : sourceLayout;
    const values: Record<string, string> = {
      brand: 'VAYUTHON', edition,
      title: template.title || 'Certificate of Participation', subtitle: template.subtitle || 'PROUDLY PRESENTED TO',
      name, award, description: template.description || '', issuer: template.issuer || '',
      id: credential.id, verify: resolvedVerifyUrl,
    };
    const resolveLayerText = (item: CertificateTemplate['elements'][number]) => (blankPrint && !printOverlay && ['name', 'award', 'track', 'squad', 'id', 'verify'].includes(item.key) ? '' : item.text ?? values[item.key] ?? '').replace(/\{\{\s*(name|award|track|squad|id|date|edition|verifyUrl|reference)\s*\}\}/gi, (token) => {
      const field = token.replace(/[{}\s]/g, '').toLowerCase();
      const placeholders: Record<string, string> = { name, award, track, squad: squad || '', id: credential.id, date: issuedDate, edition, reference: credential.program_design?.reference || '', verifyurl: resolvedVerifyUrl };
      return blankPrint && !printOverlay && (field === 'id' || field === 'verifyurl') ? '' : placeholders[field] || '';
    });
    const elements = layout.map((item) => {
      const key = item.key;
      const interpolatedText = resolveLayerText(item);
      const safeX = Math.max(30, Math.min(1170, item.x));
      const safeY = Math.max(50, Math.min(805, item.y));
      const anchor = item.align === 'start' ? 'start' : item.align === 'end' ? 'end' : 'middle';
      const availableWidth = anchorWidth(item.align, safeX);
      const boxWidth = Math.min(item.width || 1100, availableWidth);
      const box = certificateLayerBox(item, interpolatedText);
      const boxHeight = box.height;
      const clipId = `text-layer-clip-${layout.indexOf(item)}`;
      const lines = wrapCertificateText(interpolatedText, boxWidth, item.size);
      const lineHeight = item.lineHeight || item.size * 1.2;
      const maxLines = Math.max(1, Math.floor(boxHeight / lineHeight));
      if (lines.length > maxLines) {
        lines.length = maxLines;
        lines[maxLines - 1] = `${lines[maxLines - 1].slice(0, Math.max(1, lines[maxLines - 1].length - 1))}…`;
      }
      const escapedLines = lines.map(escapeXml);
      const text = escapedLines.length > 1 ? escapedLines.map((line, index) => `<tspan x="${safeX}" dy="${index === 0 ? 0 : lineHeight}">${line}</tspan>`).join('') : escapedLines[0];
      const fill = item.color || (['brand', 'name', 'award', 'issuer'].includes(key) ? template.primary : template.accent);
      const weight = item.weight || (['brand', 'edition', 'subtitle', 'award', 'id'].includes(key) ? '700' : '400');
      const family = (item.fontFamily || 'Georgia').replace(/[^a-zA-Z0-9 ,'-]/g, '');
      const transform = item.rotation ? ` transform="rotate(${Math.max(-180, Math.min(180, item.rotation))} ${safeX} ${safeY})"` : '';
      return `<text x="${safeX}" y="${safeY}" text-anchor="${anchor}" clip-path="url(#${clipId})" font-family="${escapeXml(family)}" font-size="${item.size}" font-weight="${weight}" font-style="${item.italic ? 'italic' : 'normal'}" letter-spacing="${item.letterSpacing || 0}" opacity="${item.opacity ?? 1}" fill="${escapeXml(fill)}"${transform}>${text}</text>`;
    }).join('\n');
    const textClips = layout.map((item, index) => {
      const x = Math.max(30, Math.min(1170, item.x)); const width = Math.min(item.width || 1100, anchorWidth(item.align, x));
      const clipX = item.align === 'start' ? x : item.align === 'end' ? x - width : x - width / 2;
      const box = certificateLayerBox(item, resolveLayerText(item));
      const height = box.height;
      return `<clipPath id="text-layer-clip-${index}" clipPathUnits="userSpaceOnUse"><rect x="${clipX}" y="${box.y}" width="${width}" height="${height}"/></clipPath>`;
    }).join('');
    const imageRect = template.backgroundImageRect || (template.backgroundMode === 'template' ? { x: 0, y: 0, width: 1200, height: 850, opacity: 1 } : { x: 25, y: 25, width: 1150, height: 800, opacity: 0.32 });
    const image = template.backgroundImage ? `<image href="${escapeXml(template.backgroundImage)}" x="${imageRect.x}" y="${imageRect.y}" width="${imageRect.width}" height="${imageRect.height}" preserveAspectRatio="xMidYMid slice" opacity="${imageRect.opacity}"/>` : '';
    const imageLayers = (template.images || []).map(item => `<image href="${escapeXml(item.src)}" x="${item.x}" y="${item.y}" width="${item.width}" height="${item.height}" preserveAspectRatio="xMidYMid meet" opacity="${item.opacity}"/>`).join('');
    let qrElement = '';
    if (template.qrCode?.enabled) {
      const qr = QRCode.create(resolvedVerifyUrl, { errorCorrectionLevel: 'M' });
      const moduleCount = qr.modules.size; const quietZone = 4; const unit = template.qrCode.size / (moduleCount + quietZone * 2);
      let path = '';
      for (let row = 0; row < moduleCount; row++) for (let col = 0; col < moduleCount; col++) {
        if (qr.modules.get(row, col)) path += `M${template.qrCode.x + (col + quietZone) * unit} ${template.qrCode.y + (row + quietZone) * unit}h${unit}v${unit}h-${unit}z`;
      }
      qrElement = `<g aria-label="QR code for certificate verification"><rect x="${template.qrCode.x}" y="${template.qrCode.y}" width="${template.qrCode.size}" height="${template.qrCode.size}" rx="2" fill="${escapeXml(template.qrCode.background)}"/><path d="${path}" fill="${escapeXml(template.qrCode.color)}"/>${template.qrCode.caption ? `<text x="${template.qrCode.x + template.qrCode.size / 2}" y="${template.qrCode.y + template.qrCode.size + 18}" text-anchor="middle" font-family="Arial, sans-serif" font-size="11" font-weight="700" fill="${escapeXml(template.qrCode.color)}">SCAN TO VERIFY</text>` : ''}</g>`;
    }
    if (printOverlay) {
      const qr = template.qrCode;
      const x = qr && qr.y + qr.size + (qr.caption ? 22 : 0) >= 784 && qr.x < 740 && qr.x + qr.size > 460
        ? (qr.x > 310 ? 175 : 1010) : 600;
      const fallback = layout.length ? '' : `<rect x="${x - 126}" y="785" width="252" height="25" rx="3" fill="#fff"/><text x="${x}" y="802" text-anchor="middle" font-family="Courier New" font-size="12" font-weight="700" fill="#101d30">${escapeXml(credential.id)}</text>`;
      return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="850" viewBox="0 0 1200 850" role="img"><defs>${textClips}</defs>${qrElement}${elements}${fallback}</svg>`;
    }
    const frame = template.frame || '#101d30';
    const border = template.borderStyle === 'minimal'
      ? `<rect x="25" y="25" width="1150" height="800" fill="${escapeXml(template.paper)}" stroke="${escapeXml(template.accent)}" stroke-width="1.5"/>`
      : template.borderStyle === 'single'
        ? `<rect x="25" y="25" width="1150" height="800" fill="${escapeXml(template.paper)}" stroke="${escapeXml(template.accent)}" stroke-width="5"/>`
        : `<rect x="25" y="25" width="1150" height="800" fill="${escapeXml(template.paper)}" stroke="${escapeXml(template.accent)}" stroke-width="4"/><rect x="45" y="45" width="1110" height="760" fill="none" stroke="${escapeXml(template.accent)}" stroke-width="1"/>`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="850" viewBox="0 0 1200 850" role="img"><defs>${textClips}</defs><rect width="1200" height="850" fill="${escapeXml(frame)}"/>${border}${image}${imageLayers}${qrElement}${elements}</svg>`;
    return prepareCertificateExport(svg, template, exportOptions);
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="850" viewBox="0 0 1200 850" role="img" aria-labelledby="title description">
  <title id="title">VAYUTHON Certificate for ${escapeXml(name)}</title>
  <desc id="description">${escapeXml(certificateTitle)} for ${escapeXml(name)}. ${escapeXml(award)} certificate issued by GenMitra Innovations LLP.</desc>
  <defs>
    <linearGradient id="paper" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fffefa"/><stop offset="1" stop-color="#f4f0e7"/></linearGradient>
    <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#d9bd78"/><stop offset=".5" stop-color="#a9823e"/><stop offset="1" stop-color="#e2cb91"/></linearGradient>
  </defs>
  <rect width="1200" height="850" fill="#101d30"/>
  <rect x="25" y="25" width="1150" height="800" rx="3" fill="url(#paper)" stroke="url(#gold)" stroke-width="3"/>
  <rect x="39" y="39" width="1122" height="772" fill="none" stroke="#d8c99f" stroke-width="1"/>
  <path d="M58 155V58h97 M1045 58h97v97 M58 695v97h97 M1045 792h97v-97" fill="none" stroke="#b28a42" stroke-width="2"/>
  <path d="M80 175V80h95 M1025 80h95v95 M80 675v95h95 M1025 770h95v-95" fill="none" stroke="#d9cfb7" stroke-width="1"/>
  <circle cx="600" cy="112" r="37" fill="#14243a" stroke="url(#gold)" stroke-width="2"/>
  <circle cx="600" cy="112" r="29" fill="none" stroke="#d9bd78" stroke-width=".8"/>
  <path d="M585 124l15-27 15 27h-8l-7-13-7 13z" fill="#e2cb91"/>
  <text x="600" y="177" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-size="27" font-weight="700" letter-spacing="7" fill="#14243a">VAYUTHON</text>
  <text x="600" y="202" text-anchor="middle" font-family="Arial, sans-serif" font-size="10" font-weight="700" letter-spacing="3.4" fill="#a9823e">OPEN INNOVATION HACKATHON  ·  ${escapeXml(edition)}</text>
  <line x1="415" y1="229" x2="785" y2="229" stroke="#d9cfb7" stroke-width="1"/>
  <text x="600" y="278" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-size="17" font-style="italic" letter-spacing="1" fill="#6c7785">${escapeXml(certificateTitle)}</text>
  <text x="600" y="322" text-anchor="middle" font-family="Arial, sans-serif" font-size="11" font-weight="700" letter-spacing="3.5" fill="#a9823e">PROUDLY PRESENTED TO</text>
  <text x="600" y="395" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-size="${fitNameSize(name)}" font-weight="700" fill="#14243a">${escapeXml(name)}</text>
  <line x1="300" y1="416" x2="900" y2="416" stroke="url(#gold)" stroke-width="1.5"/>
  <text x="600" y="459" text-anchor="middle" font-family="Arial, sans-serif" font-size="20" font-weight="700" fill="#253850">${escapeXml(award)}</text>
  <text x="600" y="496" text-anchor="middle" font-family="Arial, sans-serif" font-size="13" fill="#667281">${escapeXml(certificateDescription)}</text>
  <rect x="220" y="527" width="760" height="44" rx="3" fill="#f0eadb"/>
  <text x="600" y="554" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" font-weight="700" letter-spacing=".8" fill="#425267">${escapeXml(groupLine)}</text>
  <line x1="110" y1="625" x2="1090" y2="625" stroke="#ded6c6" stroke-width="1"/>
  <text x="130" y="661" font-family="Arial, sans-serif" font-size="10" font-weight="700" letter-spacing="1.6" fill="#a9823e">ISSUED</text>
  <text x="130" y="686" font-family="Georgia, 'Times New Roman', serif" font-size="16" fill="#253850">${escapeXml(issuedDate)}</text>
  <text x="600" y="660" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-size="16" font-style="italic" fill="#253850">GenMitra Innovations LLP</text>
  <line x1="460" y1="671" x2="740" y2="671" stroke="#b28a42" stroke-width="1"/>
  <text x="600" y="691" text-anchor="middle" font-family="Arial, sans-serif" font-size="9" font-weight="700" letter-spacing="1.5" fill="#7b8490">EVENT ORGANISER</text>
  <circle cx="1030" cy="665" r="34" fill="none" stroke="url(#gold)" stroke-width="2"/>
  <circle cx="1030" cy="665" r="27" fill="none" stroke="#d9cfb7" stroke-width="1"/>
  <path d="M1018 665l8 8 16-19" fill="none" stroke="#a9823e" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
  <text x="1030" y="711" text-anchor="middle" font-family="Arial, sans-serif" font-size="8" font-weight="700" letter-spacing="1.2" fill="#7b8490">VERIFIED</text>
  <text x="600" y="755" text-anchor="middle" font-family="Arial, sans-serif" font-size="10" font-weight="700" letter-spacing="1" fill="#596678">CREDENTIAL ID  ·  ${escapeXml(credential.id)}</text>
  <text x="600" y="779" text-anchor="middle" font-family="Arial, sans-serif" font-size="10" fill="#87909b">Verify this certificate at  ${escapeXml(resolvedVerifyUrl)}</text>
</svg>`;
  return prepareCertificateExport(svg, undefined, exportOptions);
}
