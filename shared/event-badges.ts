export const badgeLabels = {
  title: 'Event title',
  name: 'Name field',
  team: 'Team and role field',
  affiliation: 'College or organisation field',
  qr: 'QR and serial',
} as const;

export type BadgeLayer = keyof typeof badgeLabels;
export type BadgePosition = { x: number; y: number; size: number; text: string };
export type BadgeSide = 'front' | 'back';
export type BadgeFlip = 'long-edge' | 'short-edge';
export type BadgeLogo = {
  kind: 'event' | 'sponsor';
  side: BadgeSide;
  name: string;
  source: string;
  x: number;
  y: number;
  width: number;
  height: number;
};
export type BadgeBackground = {
  source: string;
  mode: 'template' | 'overlay';
  x: number;
  y: number;
  width: number;
  height: number;
  opacity: number;
};

export const badgeBackgroundRect = {
  template: { x: 0, y: 0, width: 100, height: 100, opacity: 1 },
  overlay: { x: 5, y: 5, width: 90, height: 90, opacity: .32 },
} as const;
export const maxBadgeBackgroundBytes = 1_000_000;
export const maxBadgeBackgroundSourceLength = Math.ceil(maxBadgeBackgroundBytes / 3) * 4 + 32;
export const maxBadgeLogos = 6;
export const maxBadgeLogoBytes = 128 * 1024;
export const maxBadgeLogoSourceLength = Math.ceil(maxBadgeLogoBytes / 3) * 4 + 32;
export const badgeImageSourcePattern = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

export type BadgeLayout = {
  width: number;
  height: number;
  paperWidth: number;
  paperHeight: number;
  margin: number;
  gap: number;
  cropMarks: boolean;
  ink: string;
  accent: string;
  background: string;
  layers: Record<BadgeLayer, BadgePosition>;
  flip?: BadgeFlip;
  back?: { text: string; ink: string; accent: string; background: string };
  logos?: BadgeLogo[];
  artwork?: Partial<Record<BadgeSide, BadgeBackground>>;
};

export const defaultBadgeBack = { text: '', ink: '#17243a', accent: '#bf461c', background: '#ffffff' };

export const badgeLayers = Object.keys(badgeLabels) as BadgeLayer[];

export const defaultBadgeLayout: BadgeLayout = {
  width: 70,
  height: 100,
  paperWidth: 210,
  paperHeight: 297,
  margin: 8,
  gap: 5,
  cropMarks: true,
  ink: '#17243a',
  accent: '#bf461c',
  background: '#ffffff',
  layers: {
    title: { x: 9, y: 11, size: 6, text: 'VAYUTHON' },
    name: { x: 9, y: 25, size: 3, text: 'Name' },
    team: { x: 9, y: 38, size: 3, text: 'Team & Role' },
    affiliation: { x: 9, y: 51, size: 3, text: 'College / Organisation' },
    qr: { x: 50, y: 78, size: 25, text: '' },
  },
};

export function badgeSheet(layout: BadgeLayout) {
  const { width, height, paperWidth, paperHeight, margin, gap } = layout;
  const columns = Math.max(0, Math.floor((paperWidth - 2 * margin + gap + 1e-8) / (width + gap)));
  const rows = Math.max(0, Math.floor((paperHeight - 2 * margin + gap + 1e-8) / (height + gap)));
  return { columns, rows, perSheet: columns * rows };
}

export function badgeLayoutError(layout: BadgeLayout) {
  const measures = [
    [layout.width, 35, 300], [layout.height, 35, 300],
    [layout.paperWidth, 35, 600], [layout.paperHeight, 35, 600],
    [layout.margin, 0, 50], [layout.gap, 0, 30],
  ] as const;
  if (measures.some(([value, min, max]) => !Number.isFinite(value) || value < min || value > max)) {
    return 'Enter card and sheet dimensions, margins, and spacing within the editor limits.';
  }
  for (const key of badgeLayers) {
    const { x, y, size, text } = layout.layers[key];
    const isQr = key === 'qr';
    if (![x, y, size].every(Number.isFinite) || x < 0 || x > 100 || y < 0 || y > 100
      || size < (isQr ? 18 : 2) || size > (isQr ? 80 : 20) || (!isQr && !text.trim())) {
      return `Check the settings for ${badgeLabels[key]}.`;
    }
  }
  if (!badgeSheet(layout).perSheet) return 'The card does not fit on the selected sheet with these margins.';
  const qr = layout.layers.qr;
  const x = qr.x * layout.width / 100;
  const y = qr.y * layout.height / 100;
  if (x - qr.size / 2 < 1 || x + qr.size / 2 > layout.width - 1
    || y - qr.size / 2 < 1 || y + qr.size / 2 + 5 > layout.height) {
    return 'Move or resize the QR so the entire code and serial fit on the card.';
  }
  for (const logo of layout.logos ?? []) {
    if (![logo.x, logo.y, logo.width, logo.height].every(Number.isFinite)
      || logo.x < 0 || logo.y < 0 || logo.width < 3 || logo.height < 3
      || logo.x * layout.width / 100 + logo.width > layout.width + 1e-8
      || logo.y * layout.height / 100 + logo.height > layout.height + 1e-8) {
      return `Move or resize the logo for ${logo.name} so it fits on the badge.`;
    }
  }
  for (const artwork of Object.values(layout.artwork ?? {})) {
    if (![artwork.x, artwork.y, artwork.width, artwork.height, artwork.opacity].every(Number.isFinite)
      || artwork.x < 0 || artwork.y < 0 || artwork.width < 1 || artwork.height < 1
      || artwork.x + artwork.width > 100 || artwork.y + artwork.height > 100
      || artwork.opacity < 0 || artwork.opacity > 1) {
      return 'Adjust the imported artwork size, position, and opacity to fit the badge.';
    }
  }
  return '';
}

export function badgeSerial(serial: number) {
  return `VAY-${String(serial).padStart(4, '0')}`;
}

export const badgeTokenPrefix = 'VAYBADGE-';

export const badgeDeskRoles = ['volunteer', 'onboarder', 'coordinator', 'admin', 'super_admin'] as const;

export function canManageBadgeAssignments(role?: string) {
  return role === 'coordinator' || role === 'admin' || role === 'super_admin';
}
