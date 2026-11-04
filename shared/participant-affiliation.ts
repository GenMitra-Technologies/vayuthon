export const PARTICIPANT_STATUSES = ['student', 'alumni', 'professional', 'independent'] as const;
export type ParticipantStatus = typeof PARTICIPANT_STATUSES[number];
export const PARTICIPANT_STATUS_LABELS: Record<ParticipantStatus, string> = {
  student: 'Student', alumni: 'Alumni', professional: 'Working professional', independent: 'Independent / Other',
};
export interface ParticipantAffiliation {
  participantStatus?: ParticipantStatus;
  college?: string | null;
  collegeId?: string | null;
  degree?: string | null;
  graduationYear?: number | string | null;
  organization?: string | null;
  jobRole?: string | null;
}
export function isInstitutionParticipant(status?: string | null) { return !status || status === 'student' || status === 'alumni'; }
export function affiliationError(value: ParticipantAffiliation): string {
  const status = value.participantStatus || 'student';
  if (!PARTICIPANT_STATUSES.includes(status)) return 'Choose a valid participant status.';
  if (isInstitutionParticipant(status)) {
    if ((value.college || '').trim().length < 2) return 'Enter your current or former College / Institution (at least 2 characters).';
    if ((value.college || '').length > 200) return 'Institution cannot exceed 200 characters.';
    if (status === 'student' && (value.degree || '').trim().length < 2) return 'Enter your degree program.';
    if ((value.degree || '').length > 100) return 'Degree cannot exceed 100 characters.';
    const year = Number(value.graduationYear);
    const min = status === 'alumni' ? 1950 : 2024;
    const max = status === 'alumni' ? 2026 : 2032;
    if (!Number.isInteger(year) || year < min || year > max) return `Graduation year must be between ${min} and ${max}.`;
  } else {
    if (status === 'professional' && (value.organization || '').trim().length < 2) return 'Enter your company / organization.';
    if (status === 'professional' && (value.jobRole || '').trim().length < 2) return 'Enter your job role.';
  }
  if ((value.organization || '').length > 200) return 'Organization cannot exceed 200 characters.';
  if ((value.jobRole || '').length > 100) return 'Job role cannot exceed 100 characters.';
  return '';
}
export function normalizeAffiliation<T extends ParticipantAffiliation>(value: T) {
  const participantStatus = value.participantStatus || 'student';
  const academic = isInstitutionParticipant(participantStatus);
  return { ...value, participantStatus,
    college: academic ? (value.college || '').trim() : '',
    collegeId: academic ? value.collegeId || undefined : undefined,
    degree: academic ? (value.degree || '').trim() : '',
    graduationYear: academic ? Number(value.graduationYear) : null,
    organization: academic ? '' : (value.organization || '').trim(),
    jobRole: academic ? '' : (value.jobRole || '').trim(),
  };
}
export function affiliationSummary(value: ParticipantAffiliation) {
  const status = value.participantStatus || 'student';
  const parts = isInstitutionParticipant(status)
    ? [value.college, value.degree, value.graduationYear]
    : [value.organization, value.jobRole];
  return [PARTICIPANT_STATUS_LABELS[status], ...parts.filter(Boolean)].join(' · ');
}
