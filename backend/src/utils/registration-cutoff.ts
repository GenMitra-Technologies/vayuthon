import { formatDateTimeIST } from './timezone.ts';

export function registrationCutoffReached(closeAt: string | null | undefined, now = Date.now()): boolean {
  if (!closeAt) return false;
  const cutoff = Date.parse(closeAt);
  return !Number.isFinite(cutoff) || now >= cutoff;
}

export function checkoutClosedMessage(closeAt?: string | null): string {
  const formatted = closeAt ? formatDateTimeIST(closeAt) : null;
  return formatted
    ? `Online squad payments closed on ${formatted}. If you already paid, check your payment status.`
    : 'Online squad payments are closed. If you already paid, check your payment status.';
}
