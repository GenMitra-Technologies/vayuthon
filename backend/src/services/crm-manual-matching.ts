import { crmMobile } from '../../../shared/crm-manual-leads.ts';
import { squadFollowUpStage } from './registration-follow-up-stage.ts';

type Contact = { mobile: string; email?: string | null };
type Candidate = { email?: string | null; phone?: string | null };
type Profile = Candidate & { id: string; created_at?: string };
type Member = Candidate & { team_id: string; user_id?: string | null };
type Team = { id: string; public_id?: string; created_at?: string; captain_user_id?: string | null;
  captain_email?: string | null; captain_phone?: string | null; status: string; payments?: Parameters<typeof squadFollowUpStage>[0]['payments'] };

// Matching runs only when staff read CRM. This has no write access and does not
// claim or modify any identity, signup, team, payment, or consent.
export function matchManualRegistration(lead: Contact, profiles: Profile[], teams: Team[], members: Member[]) {
  const email = (value?: string | null) => value?.trim().toLowerCase() || '';
  const wantedEmail = email(lead.email);
  const samePhone = (value?: string | null) => crmMobile(value) === lead.mobile;
  const phoneProfiles = profiles.filter(row => samePhone(row.phone));
  const candidates = phoneProfiles.filter(row => !wantedEmail || !email(row.email) || email(row.email) === wantedEmail);
  if (candidates.length > 1) return { registration_stage: 'needs_review' as const };
  const profile = candidates[0];
  const byTeam = new Map<string, Member[]>();
  for (const member of members) {
    if (!samePhone(member.phone) && (!profile || member.user_id !== profile.id)) continue;
    const list = byTeam.get(member.team_id) || [];
    list.push(member);
    byTeam.set(member.team_id, list);
  }
  let hasConflict = phoneProfiles.length > candidates.length;
  const active = teams.filter(team => {
    if (!['draft','pending_payment','waitlisted','confirmed','checked_in'].includes(team.status)) return false;
    if (profile && (team.captain_user_id === profile.id || byTeam.get(team.id)?.some(member => member.user_id === profile.id))) return true;
    const contacts = [
      ...(samePhone(team.captain_phone) ? [team.captain_email] : []),
      ...(byTeam.get(team.id) || []).filter(member => samePhone(member.phone)).map(member => member.email),
    ].map(email);
    if (!contacts.length) return false;
    if (!wantedEmail) return true;
    if (contacts.includes(wantedEmail)) return true;
    if (contacts.some(Boolean)) hasConflict = true;
    return contacts.every(value => !value);
  });
  if (active.length > 1 || (hasConflict && !profile)) return { registration_stage: 'needs_review' as const };
  const team = active[0];
  if (!team) return profile
    ? { registration_stage: 'squad_pending' as const, account_created_at: profile.created_at }
    : { registration_stage: 'not_registered' as const };
  const paid = (team.payments || []).some(row => row.status === 'success' && !row.upgrade_for_plan && !row.plan_change_retired_at);
  return {
    registration_stage: team.status === 'confirmed' || team.status === 'checked_in' ? 'confirmed' as const
      : paid ? 'payment_review' as const : squadFollowUpStage(team),
    account_created_at: profile?.created_at, squad_created_at: team.created_at, matched_public_id: team.public_id,
  };
}
