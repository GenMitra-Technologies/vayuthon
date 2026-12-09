import { crmContactChannels, type CrmContactChannel } from './crm-follow-up.ts';
import type { RegistrationFollowUpStage } from './registration-follow-up.ts';

const draftSteps: Record<RegistrationFollowUpStage, { subject: string; message: string; call: string }> = {
  squad_pending: {
    subject: 'Need help creating your VAYUTHON squad?',
    message: 'Have you been able to create or join a squad? If you’re stuck, reply and tell us where. You can find your squad options at https://vayuthon.genmitra.com/dashboard/#squad',
    call: 'Ask whether they’re trying to create or join a squad. Guide them to Dashboard → Squad if they want help.',
  },
  squad_created: {
    subject: 'Next step for your VAYUTHON squad',
    message: 'Your squad is saved. When you’re ready, the captain can open Dashboard → Payment to review the plan and see the available checkout options: https://vayuthon.genmitra.com/dashboard/#payment',
    call: 'Confirm you’re speaking with the captain. Ask if they need help finding Dashboard → Payment or reviewing their plan.',
  },
  payment_pending: {
    subject: 'Checking in on your VAYUTHON registration',
    message: 'Do you need help with your squad’s checkout? If you’ve already paid or noticed a charge, please don’t pay again. Reply so we can check. Otherwise, the captain can review checkout under Dashboard → Payment: https://vayuthon.genmitra.com/dashboard/#payment',
    call: 'Ask whether they saw a charge. If yes, verify it before suggesting another payment. If not, offer help finding Dashboard → Payment.',
  },
  squad_incomplete: {
    subject: 'Need help finishing your VAYUTHON squad details?',
    message: 'Do you need help finishing your squad details? The captain can review them under Dashboard → Squad: https://vayuthon.genmitra.com/dashboard/#squad. Reply if you’re stuck.',
    call: 'Ask which squad details are incomplete. Guide the captain to Dashboard → Squad; don’t ask for payment.',
  },
  waitlisted: {
    subject: 'Your VAYUTHON waitlist',
    message: 'Your squad is on the waitlist. No payment is needed while you’re waiting. Reply if you have a question about your registration.',
    call: 'Explain that the squad is on the waitlist and shouldn’t pay while waiting. Don’t promise a place or a date.',
  },
};

export function buildCrmOutreachDraft(stage: RegistrationFollowUpStage, channel: CrmContactChannel) {
  const template = draftSteps[stage];
  if (channel === 'call') return {
    subject: '',
    body: `Hi, this is the VAYUTHON support team. Is now a good time to talk about your registration?\n\n${template.call}`,
  };
  return { subject: template.subject, body: `Hi, this is the VAYUTHON support team.\n\n${template.message}` };
}

export function outreachEmailHref(email: string | undefined, subject: string, body: string) {
  // Only a single mailbox, not a list or injected headers. Keep user edits in the draft body.
  const address = email?.trim();
  if (!address || address.length > 254 || !/^[^\s@,;:?<>#&]+@[^\s@,;:?<>#&]+\.[^\s@,;:?<>#&]+$/.test(address)) return null;
  const [local, domain] = address.split('@');
  return `mailto:${encodeURIComponent(local)}@${encodeURIComponent(domain)}?subject=${encodeURIComponent(subject.replace(/[\r\n]/g, ' '))}&body=${encodeURIComponent(body)}`;
}

export function outreachWhatsAppHref(phone: string | undefined, body: string) {
  const number = phone?.trim();
  if (!number || !/^\+?[\d\s()-]+$/.test(number)) return null;
  const digits = number.replace(/\D/g, '');
  const recipient = /^91[6-9]\d{9}$/.test(digits) ? digits
    : !number.startsWith('+') && /^[6-9]\d{9}$/.test(digits) ? `91${digits}`
    : number.startsWith('+') && /^[1-9]\d{9,14}$/.test(digits) ? digits : null;
  return recipient ? `https://wa.me/${recipient}?text=${encodeURIComponent(body)}` : null;
}

export function latestCompletedCrmContact(notes: readonly unknown[] | undefined) {
  let latest: { channel: CrmContactChannel; created_at: string; author_id?: string } | null = null;
  for (const entry of notes || []) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as Record<string, unknown>;
    if (item.kind !== 'contact' || typeof item.channel !== 'string' || !Object.hasOwn(crmContactChannels, item.channel)
      || typeof item.created_at !== 'string' || !Number.isFinite(Date.parse(item.created_at))) continue;
    if (!latest || Date.parse(item.created_at) >= Date.parse(latest.created_at)) {
      latest = { channel: item.channel as CrmContactChannel, created_at: item.created_at,
        author_id: typeof item.author_id === 'string' ? item.author_id : undefined };
    }
  }
  return latest;
}
