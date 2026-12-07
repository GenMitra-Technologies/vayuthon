export function normalizeTeamInviteCode(value: string): string {
  return value.toUpperCase().replace(/\s/g, '');
}

export function teamInviteCodeError(code: string): string {
  if (/^[A-F0-9]{16}$/.test(code)) return '';
  const guidance = 'Ask the captain to copy the 16-character code from Invite teammates.';
  if (/^VAYU\d{2}-SQ-\d{4,}$/.test(code)) {
    return `That is a Squad ID, not an invite code. ${guidance}`;
  }
  return `Enter the team invite code, not the Squad ID. ${guidance}`;
}
