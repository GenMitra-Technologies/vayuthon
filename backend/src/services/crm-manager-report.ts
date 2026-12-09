import { crmReportReferralTypes, type CrmManagerReport } from '../../../shared/crm-manager-report.ts';
import { istClock, matchesCrmQueue } from '../../../shared/crm-follow-up.ts';
import { registrationFollowUpLabels, type RegistrationFollowUpStage } from '../../../shared/registration-follow-up.ts';

type ReportSquad = { id: string; status: string; referrer_type?: string | null; referred_by_code?: string | null;
  payments?: Array<{ status?: string; provider?: string; upgrade_for_plan?: string | null }> | null };
type Lead = { registration_stage: RegistrationFollowUpStage; stage_since?: string;
  lead?: { stage?: string; owner_id?: string; next_follow_up_at?: string; follow_up_time?: string } | null };
const activeSquadStatuses = ['draft', 'pending_payment', 'waitlisted', 'confirmed', 'checked_in'];

export function summarizeCrmManagerReport(rawSquads: ReportSquad[], leads: Lead[], owners: { id: string; name: string }[], now = new Date()): CrmManagerReport {
  const squadRows = [...new Map(rawSquads.filter(row => activeSquadStatuses.includes(row.status)).map(row => [row.id, row])).values()];
  const counts = { total: squadRows.length, onlineCheckout: 0, confirmed: 0, checkoutConfirmed: 0, paymentReview: 0 };
  const source = new Map<keyof typeof crmReportReferralTypes, { squads: number; confirmed: number }>();
  for (const squad of squadRows) {
    const confirmed = squad.status === 'confirmed' || squad.status === 'checked_in';
    const payments = (squad.payments || []).filter(row => !row.upgrade_for_plan);
    const checkout = payments.some(row => row.provider === 'cashfree' || row.provider === 'razorpay');
    if (confirmed) counts.confirmed++;
    if (checkout) counts.onlineCheckout++;
    if (checkout && confirmed) counts.checkoutConfirmed++;
    if (!confirmed && payments.some(row => row.status === 'success')) counts.paymentReview++;
    const type = (['squad', 'student_ambassador', 'influencer'].includes(squad.referrer_type || '') ? squad.referrer_type
      : squad.referred_by_code ? 'other' : 'none') as keyof typeof crmReportReferralTypes;
    const group = source.get(type) || { squads: 0, confirmed: 0 };
    group.squads++;
    if (confirmed) group.confirmed++;
    source.set(type, group);
  }

  const nowMs = now.getTime();
  const queueClock = istClock(now);
  const staff = new Map(owners.map(owner => [owner.id, owner.name]));
  const ownerNameCount = new Map<string, number>();
  for (const owner of owners) ownerNameCount.set(owner.name, (ownerNameCount.get(owner.name) || 0) + 1);
  const overdue = new Map<string, number>();
  const open = leads.filter(row => !['converted', 'not_interested'].includes(row.lead?.stage || ''));
  for (const row of open) {
    if (!matchesCrmQueue(row.lead || null, 'overdue', '', queueClock)) continue;
    const ownerId = row.lead?.owner_id;
    const key = ownerId ? staff.has(ownerId) ? ownerId : 'unavailable' : 'unassigned';
    overdue.set(key, (overdue.get(key) || 0) + 1);
  }
  const stages = (Object.keys(registrationFollowUpLabels) as RegistrationFollowUpStage[]).map(stage => {
    const rows = open.filter(row => row.registration_stage === stage);
    const ages = rows.flatMap(row => {
      const at = Date.parse(row.stage_since || '');
      return Number.isFinite(at) && at <= nowMs ? [(nowMs - at) / 3_600_000] : [];
    }).sort((a, b) => a - b);
    const center = ages.length / 2;
    const median = ages.length ? (ages.length % 2 ? ages[Math.floor(center)] : (ages[center - 1] + ages[center]) / 2) : null;
    return { stage, count: rows.length, timedCount: ages.length, medianAgeHours: median === null ? null : Math.round(median) };
  });
  return {
    generatedAt: now.toISOString(),
    squads: counts,
    stages,
    overdue: { total: [...overdue.values()].reduce((a, b) => a + b, 0),
      byOwner: [...overdue].map(([key, count]) => {
        const name = staff.get(key);
        const label = name ? (ownerNameCount.get(name) || 0) > 1 ? `${name} · ${key.slice(-6)}` : name
          : key === 'unassigned' ? 'Unassigned' : 'Former or unavailable owner';
        return { key, label, count };
      }).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)) },
    referrals: [...source].map(([type, group]) => ({ type, ...group })).sort((a, b) => b.squads - a.squads || a.type.localeCompare(b.type)),
  };
}
