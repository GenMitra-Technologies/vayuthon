export const badgeLabels = {
  title: 'Event title',
  name: 'Name field',
  team: 'Team and role field',
  affiliation: 'College or organisation field',
  qr: 'QR and serial',
} as const;

export type BadgeLayer = keyof typeof badgeLabels;
export type BadgePosition = { x: number; y: number; size: number; text: string };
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
};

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
