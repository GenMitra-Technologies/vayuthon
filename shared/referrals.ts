/**
 * VAYUTHON 2026 Referral & Ambassador System - Shared Contracts and Helpers
 */

export const VAYUTHON_REF_KEY = 'vayuthon_ref';
export const REF_COOKIE_MAX_AGE_SECONDS = 30 * 24 * 60 * 60; // 30 days
export const EVENT_NAME = 'VAYUTHON 2026';
export const EVENT_DATES = '19-20 Dec 2026';
export const REGISTRATION_PRICE_TEXT = 'Team Pass ₹499 per team or Team Pass + Meals ₹1,199 per team';
export const DEFAULT_SITE_URL = 'https://vayuthon.genmitra.com';
export const DEFAULT_MILESTONE_THRESHOLDS = [5, 10, 20];
export const DEFAULT_REFERRAL_MILESTONES = DEFAULT_MILESTONE_THRESHOLDS.map((threshold) => ({ threshold, reward_label: '' }));

export interface ReferralMilestone {
  threshold: number;
  reward_label: string;
}

export function normalizeReferralMilestones(value: unknown): ReferralMilestone[] {
  if (!Array.isArray(value)) return DEFAULT_REFERRAL_MILESTONES.map((item) => ({ ...item }));
  const seen = new Set<number>();
  return value.flatMap((item) => {
    const rawThreshold = typeof item === 'number' ? item : (item as any)?.threshold;
    const threshold = Number(rawThreshold);
    if (!Number.isSafeInteger(threshold) || threshold < 1 || seen.has(threshold)) return [];
    seen.add(threshold);
    const reward = typeof item === 'object' && item !== null ? String((item as any).reward_label || '').trim() : '';
    return [{ threshold, reward_label: reward.slice(0, 160) }];
  }).sort((a, b) => a.threshold - b.threshold);
}

export function resolveSiteUrl(customUrl?: string): string {
  if (customUrl && typeof customUrl === 'string' && customUrl.trim()) {
    return customUrl.trim().replace(/\/+$/, '');
  }
  const proc = typeof globalThis !== 'undefined' ? (globalThis as any).process : undefined;
  if (proc?.env?.PUBLIC_SITE_URL) {
    return String(proc.env.PUBLIC_SITE_URL).trim().replace(/\/+$/, '');
  }
  return DEFAULT_SITE_URL;
}

export type AmbassadorType = 'student_ambassador' | 'influencer';
export type AmbassadorStatus = 'pending' | 'approved' | 'rejected';
export type ReferrerType = 'squad' | 'student_ambassador' | 'influencer';

export interface MilestoneProgress {
  target: number;
  reached: boolean;
  remaining: number;
}

export function generateRandomCodeSuffix(length: number = 6): string {
  const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // exclude ambiguous 0/O, 1/I
  let result = '';
  for (let i = 0; i < length; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}

export function generateSquadReferralCode(): string {
  return `SQ-${generateRandomCodeSuffix(6)}`;
}

export function generateAmbassadorCode(type: AmbassadorType): string {
  const prefix = type === 'influencer' ? 'INF' : 'AMB';
  return `${prefix}-${generateRandomCodeSuffix(6)}`;
}

export function normalizeReferralCode(code: unknown): string {
  if (typeof code !== 'string') return '';
  return code.trim().toUpperCase();
}

export function isValidReferralCodeFormat(code: unknown): boolean {
  if (typeof code !== 'string') return false;
  const trimmed = code.trim().toUpperCase();
  return /^(SQ|AMB|INF)-[A-Z0-9]{4,12}$/.test(trimmed) || /^[A-Z0-9_-]{3,20}$/.test(trimmed);
}

export function buildReferralLink(code: string, siteUrl?: string): string {
  const base = resolveSiteUrl(siteUrl);
  const cleanCode = normalizeReferralCode(code);
  return `${base}/?ref=${encodeURIComponent(cleanCode)}`;
}

export function buildWhatsAppShareMessage(referralLink: string): string {
  return `Register your squad for ${EVENT_NAME} (${EVENT_DATES})! ${REGISTRATION_PRICE_TEXT}. Sign up here: ${referralLink}`;
}

export function buildWhatsAppShareUrl(referralLink: string): string {
  const message = buildWhatsAppShareMessage(referralLink);
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}

export function calculateMilestones(
  paidCount: number,
  thresholds: number[] = DEFAULT_MILESTONE_THRESHOLDS
): MilestoneProgress[] {
  const safePaid = Math.max(0, Number(paidCount) || 0);
  const sorted = [...new Set(thresholds.filter((t) => typeof t === 'number' && t > 0))].sort((a, b) => a - b);
  return sorted.map((target) => ({
    target,
    reached: safePaid >= target,
    remaining: Math.max(0, target - safePaid),
  }));
}

export interface ReferredSquadRecord {
  id: string;
  publicId?: string;
  teamName: string;
  captainName: string;
  captainEmail: string;
  captainPhone: string;
  payerEmail?: string;
  payerPhone?: string;
  status: string;
  paidAt?: string | null;
  amount?: number;
}

const COMMON_PUBLIC_DOMAINS = new Set([
  'gmail.com',
  'yahoo.com',
  'outlook.com',
  'hotmail.com',
  'icloud.com',
  'rediffmail.com',
  'protonmail.com',
  'live.com',
]);

export function detectSuspiciousPatterns(squads: ReferredSquadRecord[]): string[] {
  const flags: string[] = [];
  if (!squads || squads.length < 2) return flags;

  // 1. Same phone across multiple squads
  const phoneCounts = new Map<string, number>();
  for (const s of squads) {
    const phone = s.captainPhone?.replace(/\D/g, '');
    if (phone && phone.length >= 10) {
      phoneCounts.set(phone, (phoneCounts.get(phone) || 0) + 1);
    }
    const payerPhone = s.payerPhone?.replace(/\D/g, '');
    if (payerPhone && payerPhone.length >= 10 && payerPhone !== phone) {
      phoneCounts.set(payerPhone, (phoneCounts.get(payerPhone) || 0) + 1);
    }
  }
  for (const [phone, count] of phoneCounts.entries()) {
    if (count >= 2) {
      flags.push(`Multiple squads (${count}) registered with identical phone number ending in ${phone.slice(-4)}`);
    }
  }

  // 2. Same payer email across multiple squads
  const payerEmailCounts = new Map<string, number>();
  for (const s of squads) {
    const payerEmail = s.payerEmail?.toLowerCase().trim();
    if (payerEmail) {
      payerEmailCounts.set(payerEmail, (payerEmailCounts.get(payerEmail) || 0) + 1);
    }
  }
  for (const [payer, count] of payerEmailCounts.entries()) {
    if (count >= 2) {
      flags.push(`Multiple squads (${count}) funded by the same payer (${payer})`);
    }
  }

  // 3. Concentration of same non-public domain
  const domainCounts = new Map<string, number>();
  for (const s of squads) {
    const email = s.captainEmail?.toLowerCase().trim() || '';
    const parts = email.split('@');
    if (parts.length === 2) {
      const domain = parts[1];
      if (!COMMON_PUBLIC_DOMAINS.has(domain)) {
        domainCounts.set(domain, (domainCounts.get(domain) || 0) + 1);
      }
    }
  }
  for (const [domain, count] of domainCounts.entries()) {
    if (count >= 3) {
      flags.push(`High concentration (${count} squads) from private domain @${domain}`);
    }
  }

  return flags;
}

