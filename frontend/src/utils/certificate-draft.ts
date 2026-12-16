import { defaultCertificateTemplate, type CertificateTemplate } from './certificate-svg';

const details = (v: unknown) => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error();
  return v as Record<string, unknown>;
};
const string = (value: unknown, max = 5000) => {
  if (typeof value !== 'string' || value.length > max) throw new Error();
  return value;
};
const number = (value: unknown, low: number, high: number) => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < low || value > high) throw new Error();
  return value;
};
const enumValue = <T extends string>(value: unknown, options: readonly T[]): T => {
  if (typeof value !== 'string' || !options.includes(value as T)) throw new Error();
  return value as T;
};
const boolean = (value: unknown) => {
  if (typeof value !== 'boolean') throw new Error();
  return value;
};
const color = (value: unknown) => {
  const c = string(value, 7);
  if (!/^#[a-f\d]{6}$/i.test(c)) throw new Error();
  return c;
};
const image = (value: unknown, max: number) => {
  const source = string(value, max);
  if (!/^data:image\/(?:png|jpeg|webp);base64,[a-z\d+/]+={0,2}$/i.test(source)) throw new Error();
  return source;
};
const rect = (part: unknown) => {
  const r = details(part);
  return { x: number(r.x, 0, 1200), y: number(r.y, 0, 850), width: number(r.width, 1, 1200),
    height: number(r.height, 1, 850), opacity: number(r.opacity ?? 1, 0, 1) };
};
const uniqueKeys = (layers: { key: string }[]) => {
  if (new Set(layers.map(layer => layer.key)).size !== layers.length ||
      layers.some(layer => !/^[a-z0-9-]+$/i.test(layer.key))) throw new Error();
};

export function parseCertificateDraft(contents: string): CertificateTemplate {
  try {
    const input = details(JSON.parse(contents));
    if (input.format !== 'vayuthon-certificate-draft-v1') throw new Error();
    const t = details(input.template);
    if (!Array.isArray(t.elements) || !t.elements.length || t.elements.length > 30 ||
        !Array.isArray(t.images) || t.images.length > 12) throw new Error();
    const elements = t.elements.map(value => {
      const x = details(value);
      return {
        key: string(x.key, 60), text: string(x.text ?? ''),
        x: number(x.x, 0, 1200), y: number(x.y, 0, 850), size: number(x.size, 6, 120),
        align: enumValue(x.align, ['start', 'middle', 'end'] as const),
        width: x.width === undefined ? undefined : number(x.width, 40, 1200),
        height: x.height === undefined ? undefined : number(x.height, 12, 700),
        color: x.color === undefined ? undefined : color(x.color),
        fontFamily: x.fontFamily === undefined ? undefined : enumValue(x.fontFamily, ['Georgia', 'Arial', 'Times New Roman', 'Verdana', 'Trebuchet MS', 'Courier New']),
        weight: x.weight === undefined ? undefined : enumValue(x.weight, ['400', '700'] as const),
        italic: boolean(x.italic ?? false), autoExpand: boolean(x.autoExpand ?? false),
        letterSpacing: number(x.letterSpacing ?? 0, -5, 50), opacity: number(x.opacity ?? 1, 0, 1),
        rotation: x.rotation === undefined ? undefined : number(x.rotation, -180, 180),
        lineHeight: x.lineHeight === undefined ? undefined : number(x.lineHeight, 1, 200),
      };
    });
    const images = t.images.map(value => {
      const x = details(value);
      return { ...rect(x), key: string(x.key, 60), label: string(x.label, 100),
        kind: enumValue(x.kind, ['logo', 'sponsor', 'signature'] as const), src: image(x.src, 1_000_045) };
    });
    uniqueKeys(elements);
    uniqueKeys(images);
    if (!elements.some(layer => layer.key === 'name' && layer.text.includes('{{name}}'))) throw new Error();
    let qrCode: CertificateTemplate['qrCode'];
    if (t.qrCode !== undefined) {
      const q = details(t.qrCode);
      qrCode = { enabled: boolean(q.enabled), caption: boolean(q.caption), x: number(q.x, 0, 1200),
        y: number(q.y, 0, 850), size: number(q.size, 80, 400), color: color(q.color), background: color(q.background) };
      if (qrCode.x + qrCode.size > 1175 || qrCode.y + qrCode.size + (qrCode.caption ? 22 : 0) > 810) throw new Error();
    }
    return {
      ...defaultCertificateTemplate, title: string(t.title, 500), subtitle: string(t.subtitle ?? ''), description: string(t.description ?? ''),
      issuer: string(t.issuer ?? '', 500), primary: color(t.primary), accent: color(t.accent),
      paper: color(t.paper), frame: t.frame === undefined ? undefined : color(t.frame),
      themeId: 'custom', borderStyle: enumValue(t.borderStyle ?? 'minimal', ['double', 'single', 'minimal'] as const),
      backgroundImage: t.backgroundImage ? image(t.backgroundImage, 1_333_390) : '',
      backgroundMode: t.backgroundMode === undefined ? undefined : enumValue(t.backgroundMode, ['overlay', 'template'] as const),
      backgroundImageRect: t.backgroundImageRect === undefined ? undefined : rect(t.backgroundImageRect),
      images, elements, qrCode,
    };
  } catch {
    throw new Error('This file is not a valid VAYUTHON certificate draft.');
  }
}
