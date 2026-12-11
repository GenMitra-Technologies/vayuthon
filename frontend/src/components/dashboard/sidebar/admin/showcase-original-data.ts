import type { ShowcaseDashboardSnapshot } from '../../../../../../shared/showcase-registration';
import type { AdminRegistrationSummary } from '../../types';
import type { SquadRegistration } from './admin-roster-types';

function summary(teams: SquadRegistration[]): AdminRegistrationSummary {
  return {
    totalSquads: teams.length,
    totalBuilders: teams.reduce((total, team) => total + team.participantCount, 0),
    hardwareHybridCount: teams.filter(team => team.medium === 'hardware' || team.medium === 'hybrid').length,
    softwareCount: teams.filter(team => team.medium === 'software').length,
    confirmedCount: teams.filter(team => ['confirmed', 'checked_in'].includes(team.status)
      || ['success', 'paid', 'captured'].includes(team.payment?.status || '')).length,
  };
}

export function showcaseOriginalData(snapshot: ShowcaseDashboardSnapshot, live: SquadRegistration[], original?: AdminRegistrationSummary) {
  const synthetic: SquadRegistration[] = snapshot.records.map(row => ({
    id: row.id,
    publicId: row.squadId,
    teamName: row.teamName,
    createdAt: row.registeredAt,
    medium: row.track,
    status: row.status,
    plan: row.plan,
    problemStatement: row.problemStatement,
    participantCount: row.teamSize,
    captain: { name: row.members.find(member => member.role === 'captain')?.name || 'Captain', email: '', phone: '' },
    participants: row.members.map(member => ({
      name: member.name, email: '', college: member.college, degree: member.degree, isCaptain: member.role === 'captain',
    })),
    payment: { status: row.paymentStatus === 'paid' ? 'captured' : row.paymentStatus },
    amountPaid: row.simulatedAmountPaid,
  }));
  // Operational rows and props stay untouched; presentation continues to omit
  // genuine personal contacts, financial details and staff assignments.
  const genuine: SquadRegistration[] = snapshot.mode === 'combined' ? live.map(row => ({
    id: row.id,
    publicId: row.publicId,
    teamName: row.teamName,
    createdAt: row.createdAt,
    medium: row.medium,
    status: row.status,
    plan: row.plan,
    problemStatement: row.problemStatement,
    participantCount: row.participantCount,
    captain: { name: 'Captain', email: '', phone: '' },
    payment: row.payment?.status ? { status: row.payment.status } : null,
  })) : [];
  const base = snapshot.mode === 'combined' ? (original ?? summary(live)) : summary([]);
  const extra = summary(synthetic);
  return {
    rows: [...genuine, ...synthetic].sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? '') || a.teamName.localeCompare(b.teamName)),
    summary: {
      totalSquads: base.totalSquads + extra.totalSquads,
      totalBuilders: base.totalBuilders + extra.totalBuilders,
      hardwareHybridCount: base.hardwareHybridCount + extra.hardwareHybridCount,
      softwareCount: base.softwareCount + extra.softwareCount,
      confirmedCount: base.confirmedCount + extra.confirmedCount,
    },
  };
}
