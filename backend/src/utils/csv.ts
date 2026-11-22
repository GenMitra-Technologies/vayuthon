export function csvCell(value: unknown): string {
  const text = String(value ?? '');
  const needsTextPrefix = typeof value === 'string' && /^(?:\s*[=+\-@]|[\t\r\n])/.test(text);
  const escaped = text.replace(/"/g, '""');
  return `"${needsTextPrefix ? "'" : ''}${escaped}"`;
}
