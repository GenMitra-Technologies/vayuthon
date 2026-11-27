export function announcementLink(value: unknown): string | undefined {
  if (typeof value !== 'string') return;
  const link = value.trim();
  if (/[\\\u0000-\u001f\u007f]/.test(link)) return;
  if (link.startsWith('/') && !link.startsWith('//')) return link;
  if (/^https?:\/\//i.test(link)) {
    try {
      return new URL(link).href;
    } catch {}
  }
}

export function announcementSeverity(value: unknown) {
  return value === 'urgent' || value === 'warning' || value === 'success' ? value : 'info';
}
