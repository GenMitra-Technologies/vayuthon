import DashboardLoader from '../DashboardLoader';
import AffiliationFields from '../../registration/AffiliationFields';
import { affiliationError, normalizeAffiliation, affiliationSummary, type ParticipantStatus } from '../../../../../shared/participant-affiliation';
import MemberActions from './MemberActions';
import TeamManagement from './TeamManagement';
import TeamJoin from './TeamJoin';
import React, { useEffect, useState } from 'react';
import ActionDialog from '../ActionDialog';
import ModalPortal from '../ModalPortal';
import type { TeamData, AuthUser, TeamParticipant } from '../types';
import {
  validateFullName,
  validateEmail,
  validateIndianPhone,
  validateGraduationYear,
  sanitizePhone,
} from '../../../utils/validations';

interface TeamWorkspaceProps {
  team: TeamData | null;
  loading?: boolean;
  apiBase?: string;
  token?: string | null;
  user?: AuthUser | null;
  onSaveTeamName: (name: string) => Promise<void>;
  onTeamUpdated?: () => void;
}

export default function TeamWorkspace({ team, loading = false, apiBase = '', token, user, onSaveTeamName, onTeamUpdated }: TeamWorkspaceProps) {
  const [teamNameDraft, setTeamNameDraft] = useState<string | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [renameError, setRenameError] = useState('');

  async function renameTeam(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (teamNameDraft === null || renaming) return;
    const name = teamNameDraft.trim();
    if (name.length < 3 || name.length > 60) {
      setRenameError('Enter a team name of 3 to 60 characters.');
      return;
    }
    setRenaming(true);
    setRenameError('');
    try {
      await onSaveTeamName(name);
      setTeamNameDraft(null);
      setSuccessMsg('Team name saved.');
    } catch (error) {
      setRenameError(error instanceof Error ? error.message : 'Could not save the team name.');
    } finally {
      setRenaming(false);
    }
  }

  const [memberLinks, setMemberLinks] = useState<Record<string, string>>({});
  const [generatingLink, setGeneratingLink] = useState<string | null>(null);

  useEffect(() => {
    setMemberLinks({});
  }, [team?.id]);

  useEffect(() => {
    const refresh = () => onTeamUpdated?.();
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [onTeamUpdated]);
  const [editingMember, setEditingMember] = useState<TeamParticipant | null>(null);
  const [isAddingMember, setIsAddingMember] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [withdrawing, setWithdrawing] = useState(false);
  const [upgradingPlan, setUpgradingPlan] = useState(false);

  // Form fields for editing
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editCollege, setEditCollege] = useState('');
  const [editStatus, setEditStatus] = useState<ParticipantStatus>('student');
  const [editOrganization, setEditOrganization] = useState('');
  const [editJobRole, setEditJobRole] = useState('');
  const [editCollegeId, setEditCollegeId] = useState<string | undefined>();
  const [editDegree, setEditDegree] = useState('');
  const [editGradYear, setEditGradYear] = useState<number>(2026);

  // Form fields for adding
  const [addName, setAddName] = useState('');
  const [addEmail, setAddEmail] = useState('');
  const [addPhone, setAddPhone] = useState('');
  const [addCollege, setAddCollege] = useState('');
  const [addStatus, setAddStatus] = useState<ParticipantStatus>('student');
  const [addOrganization, setAddOrganization] = useState('');
  const [addJobRole, setAddJobRole] = useState('');
  const [addCollegeId, setAddCollegeId] = useState<string | undefined>();
  const [addDegree, setAddDegree] = useState('');
  const [addGradYear, setAddGradYear] = useState<number>(2026);

  if (!team && loading) return <DashboardLoader>Loading team details…</DashboardLoader>;

  if (!team) {
    return (
      <div className="dash-card" style={{ padding: '40px 24px', textAlign: 'center' }}>
        <h2 className="dash-panel-title">No Squad Registered</h2>
        <p className="dash-subtitle">{loading ? 'Fetching your latest squad roster.' : 'Create or join a squad to view and manage your team roster.'}</p>
      </div>
    );
  }

  const participants = team.participants || [];
  const cleanUserEmail = user?.email?.trim().toLowerCase();
  const cleanCaptainEmail = team.captain?.email?.trim().toLowerCase();
  const teamEditsEnabled = team.teamEditsEnabled !== false;
  const isCaptain = Boolean(
    team.captain?.isMe ||
    user?.role === 'admin' ||
    user?.role === 'super_admin' ||
    (cleanUserEmail && cleanCaptainEmail && cleanUserEmail === cleanCaptainEmail)
  );
  const canAddMore = participants.length < 5;

  const withdrawTeam = async () => {
    if (!team?.withdrawal?.canWithdraw || !isCaptain || withdrawing) return;
    const paymentNotice = team.withdrawal.paid
      ? ' This squad has a successful payment. No refund will be issued.'
      : ' Any pending checkout will be closed.';
    if (!window.confirm(`Withdraw ${team.teamName}? The squad will be marked cancelled and its records retained.${paymentNotice}`)) return;
    setErrorMsg('');
    setSuccessMsg('');
    setWithdrawing(true);
    try {
      const authToken = token || localStorage.getItem('vayuthon_token');
      const response = await fetch(`${apiBase}/api/squad/withdraw`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || 'Unable to withdraw squad.');
      setSuccessMsg('Your squad has been withdrawn. Its registration records remain available to event staff.');
      onTeamUpdated?.();
    } catch (error: any) {
      setErrorMsg(error.message || 'Unable to withdraw squad. Please try again.');
    } finally {
      setWithdrawing(false);
    }
  };

  const requestMealsUpgrade = async () => {
    if (!team || upgradingPlan) return;
    setErrorMsg('');
    setSuccessMsg('');
    setUpgradingPlan(true);
    try {
      const authToken = token || localStorage.getItem('vayuthon_token');
      const response = await fetch(`${apiBase}/api/squad/plan/upgrade-meals`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || 'Unable to request the meals upgrade.');
      const upgrade = data.upgrade;
      setSuccessMsg(upgrade.balanceDue > 0
        ? `Upgrade requested. ₹${Number(upgrade.balanceDue).toLocaleString('en-IN')} is due at the onboarder desk. Reference: ${upgrade.paymentOrderId}`
        : 'Team Pass + Meals is now active for your squad.');
      onTeamUpdated?.();
    } catch (error: any) {
      setErrorMsg(error.message || 'Unable to request the meals upgrade.');
    } finally {
      setUpgradingPlan(false);
    }
  };

  const isMemberSelf = (m: TeamParticipant | null) => {
    if (!m || !cleanUserEmail || !m.email) return false;
    return cleanUserEmail === m.email.trim().toLowerCase();
  };

  const shareConsentLink = async (member: TeamParticipant) => {
    setErrorMsg('');
    setSuccessMsg('');
    setGeneratingLink(member.id);
    try {
      let linkToken = memberLinks[member.id];
      if (!linkToken) {
        const authToken = token || localStorage.getItem('vayuthon_token');
        const res = await fetch(`${apiBase}/api/consent/members/${member.id}/link`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${authToken}` },
        });
        const data = await res.json();
        if (!res.ok || !data.success || !data.link?.token) {
          onTeamUpdated?.();
          throw new Error(data.error || 'Unable to generate consent link.');
        }
        linkToken = data.link.token;
        setMemberLinks(links => ({ ...links, [member.id]: linkToken }));
      }
      await navigator.clipboard.writeText(`${window.location.origin}/confirm/${linkToken}`);
      setSuccessMsg(`Consent link copied for ${member.name}. Ask them to confirm for themselves.`);
    } catch (err: any) {
      setErrorMsg(err.message || 'Unable to copy consent link. Please try again.');
    } finally {
      setGeneratingLink(null);
    }
  };

  const startEdit = (member: TeamParticipant) => {
    setEditingMember(member);
    setEditName(member.name);
    setEditPhone(member.phone);
    setEditStatus(member.participantStatus || 'student'); setEditOrganization(member.organization || ''); setEditJobRole(member.jobRole || ''); setEditCollegeId(member.collegeId || undefined);
    setEditCollege(member.college);
    setEditDegree(member.degree);
    setEditGradYear(member.graduationYear || 2026);
    setErrorMsg('');
    setSuccessMsg('');
  };

  const cancelEdit = () => {
    setEditingMember(null);
    setErrorMsg('');
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMember) return;
    setErrorMsg('');
    setSuccessMsg('');

    const nameRes = validateFullName(editName, 'Full Name');
    if (!nameRes.valid) {
      setErrorMsg(nameRes.error || 'Invalid name');
      return;
    }

    if (editPhone.trim()) {
      const phoneRes = validateIndianPhone(editPhone, 'Phone Number');
      if (!phoneRes.valid) {
        setErrorMsg(phoneRes.error || 'Invalid phone number');
        return;
      }
    }

    const affiliation = { participantStatus: editStatus, college: editCollege, collegeId: editCollegeId, degree: editDegree, graduationYear: editGradYear, organization: editOrganization, jobRole: editJobRole };
    const affiliationIssue = affiliationError(affiliation);
    if (affiliationIssue) { setErrorMsg(affiliationIssue); return; }

    setSaving(true);

    try {
      const authToken = token || localStorage.getItem('vayuthon_token');
      const res = await fetch(`${apiBase}/api/squad/participants/${editingMember.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          name: editName.trim(),
          phone: editPhone.trim() || undefined,
          ...normalizeAffiliation(affiliation),
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to update member profile.');
      }

      setSuccessMsg(`Updated details for ${editName} successfully!`);
      setEditingMember(null);
      if (onTeamUpdated) onTeamUpdated();
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    const nameRes = validateFullName(addName, 'Full Name');
    if (!nameRes.valid) {
      setErrorMsg(nameRes.error || 'Invalid name');
      return;
    }

    const emailRes = validateEmail(addEmail, 'Email Address');
    if (!emailRes.valid) {
      setErrorMsg(emailRes.error || 'Invalid email address');
      return;
    }

    const cleanEmail = addEmail.trim().toLowerCase();
    if (participants.some((p: any) => p.email && p.email.toLowerCase() === cleanEmail)) {
      setErrorMsg(`A teammate with email "${cleanEmail}" is already registered in this squad.`);
      return;
    }

    const phoneRes = validateIndianPhone(addPhone, 'Phone Number');
    if (!phoneRes.valid) {
      setErrorMsg(phoneRes.error || 'Invalid phone number');
      return;
    }

    const cleanPhone = addPhone.trim();
    if (participants.some((p: any) => p.phone && p.phone.trim() === cleanPhone)) {
      setErrorMsg(`A teammate with phone "${cleanPhone}" is already registered in this squad.`);
      return;
    }

    const affiliation = { participantStatus: addStatus, college: addCollege, collegeId: addCollegeId, degree: addDegree, graduationYear: addGradYear, organization: addOrganization, jobRole: addJobRole };
    const affiliationIssue = affiliationError(affiliation);
    if (affiliationIssue) { setErrorMsg(affiliationIssue); return; }

    setSaving(true);

    try {
      const authToken = token || localStorage.getItem('vayuthon_token');
      const res = await fetch(`${apiBase}/api/squad/participants`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          name: addName.trim(),
          email: cleanEmail,
          phone: cleanPhone,
          ...normalizeAffiliation(affiliation),
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to add teammate to squad.');
      }

      if (data.memberLink?.token) setMemberLinks(links => ({ ...links, [data.memberLink.participantId]: data.memberLink.token }));
      setSuccessMsg(`Added ${addName} to the squad roster!`);
      setIsAddingMember(false);
      setAddName('');
      setAddEmail('');
      setAddPhone('');
      setAddStatus('student'); setAddOrganization(''); setAddJobRole(''); setAddCollegeId(undefined);
      setAddCollege('');
      setAddDegree('');
      if (onTeamUpdated) onTeamUpdated();
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="dash-card team-details-page">

      {/* Squad Header */}
      <div className="team-details-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <p className="dash-eyebrow">YOUR SQUAD</p>
          <h2 className="dash-panel-title">{team.teamName}</h2>
          <p className="dash-subtitle">
            {!teamEditsEnabled ? 'Team edits are closed.' : isCaptain
              ? 'Keep your squad roster and details up to date.'
              : 'See your squad and update your own details. Your captain manages the roster.'}
          </p>
        </div>
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <span style={{
            fontFamily: "'Inter', sans-serif",
            fontSize: '12px',
            fontWeight: 800,
            padding: '4px 10px',
            borderRadius: '6px',
            background: '#F1F5F9',
            color: '#334155',
            border: '1px solid #CBD5E1',
          }}>
            {participants.length} of 5 members
          </span>
          {teamEditsEnabled && isCaptain && (
            <button type="button" className="btn-builder-white" onClick={() => {
              setRenameError('');
              setTeamNameDraft(team.teamName);
            }}>Edit team name</button>
          )}
          {teamEditsEnabled && isCaptain && canAddMore && (
            <button
              type="button"
              onClick={() => { setIsAddingMember(true); setEditingMember(null); setErrorMsg(''); setSuccessMsg(''); }}
              className="btn-builder-orange"
              style={{
                padding: '6px 14px',
                fontSize: '12px',
                fontWeight: 700,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                border: 'none',
              }}
            >
              <span>+</span>
              <span>Add Teammate</span>
            </button>
          )}
          {team.withdrawal?.canWithdraw && isCaptain && (
            <button type="button" className="btn-builder-white" onClick={withdrawTeam} disabled={withdrawing}>
              {withdrawing ? 'Withdrawing…' : 'Withdraw squad'}
            </button>
          )}
        </div>
      </div>

      {isCaptain && team.withdrawal?.paid && team.withdrawal.paidWithdrawalEnabled && (
        <p className="dash-subtitle" role="note">Paid-squad withdrawal is enabled by event administration. Withdrawal does not issue a refund.</p>
      )}
      {isCaptain && team.withdrawal?.paid && !team.withdrawal.paidWithdrawalEnabled && (
        <p className="dash-subtitle" role="note">Paid squads cannot be withdrawn online right now. Contact event staff about your request.</p>
      )}

      {teamEditsEnabled && teamNameDraft !== null && (
        <ActionDialog title="Edit team name" busy={renaming} onClose={() => setTeamNameDraft(null)}
          description="The updated name will appear in your squad roster.">
          <form className="dashboard-form" onSubmit={renameTeam}>
            <label className="dashboard-field">
              <span>Team name</span>
              <input className="dashboard-control" value={teamNameDraft}
                onChange={(event) => setTeamNameDraft(event.target.value)} minLength={3} maxLength={60} required />
            </label>
            {renameError && <p role="alert" className="payment-workspace-message is-error">{renameError}</p>}
            <div className="dashboard-form-actions">
              <button type="button" className="btn-builder-white" disabled={renaming} onClick={() => setTeamNameDraft(null)}>Cancel</button>
              <button type="submit" className="btn-builder-orange" disabled={renaming}>{renaming ? 'Saving…' : 'Save team name'}</button>
            </div>
          </form>
        </ActionDialog>
      )}

      <div className="dash-detail-grid team-details-facts">
        <Detail label="Public ID" value={team.publicId || 'VAYU-2026-SQ'} />
        <Detail label="Allocated Desk" value={team.tableNumber || 'Assigned at Check-in'} />
      </div>

      {team.registrationPlan && (
        <section className="team-registration-plan" aria-label="Squad registration plan">
          <div>
            <span className="dashboard-eyebrow">// REGISTRATION PLAN</span>
            <strong>{team.registrationPlan === 'team_pass_meals' ? 'Team Pass + Meals' : 'Team Pass'}</strong>
            <p>{team.registrationPlan === 'team_pass_meals' ? 'Lunch and dinner are included for registered members.' : 'Upgrade to add lunch and dinner for your registered members.'}</p>
          </div>
          {isCaptain && team.registrationPlan === 'team_pass' && ['confirmed', 'checked_in'].includes(team.status) && (
            <button type="button" className="btn-builder-white" onClick={() => void requestMealsUpgrade()} disabled={upgradingPlan}>
              {upgradingPlan ? 'Requesting…' : 'Add meals plan'}
            </button>
          )}
        </section>
      )}

      {/* Feedback Messages */}
      {errorMsg && (
        <p role="status" className="payment-workspace-message is-error" style={{ marginTop: '14px' }}>
          ⚠️ {errorMsg}
        </p>
      )}
      {successMsg && (
        <p role="status" className="payment-workspace-message is-success" style={{ marginTop: '14px' }}>
          ✓ {successMsg}
        </p>
      )}

      <div className="team-roster-heading">
        <div><h3>Your teammates</h3><p>Contact information and confirmation status</p></div>
        {teamEditsEnabled && isCaptain && canAddMore && <span className="team-roster-capacity">{5 - participants.length} {5 - participants.length === 1 ? 'spot' : 'spots'} left</span>}
      </div>
      <div className="dash-roster team-details-roster">
        {participants.map((member) => {
          const isSelf = isMemberSelf(member);
          const canEditThisMember = isCaptain || isSelf;
          const consentPending = member.confirmationStatus !== 'confirmed';

          return (
            <div
              key={member.id}
              className="dash-roster-row team-details-member"
              style={{
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '14px',
                padding: '16px',
              }}
            >
              {/* Column 1: Member Name & Email */}
              <div className="team-member-identity" style={{ minWidth: '220px', flex: '1 1 200px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <strong style={{ fontSize: '15px', color: '#0B0F19' }}>{member.name}</strong>
                  {isSelf && (
                    <span style={{
                      fontFamily: "'JetBrains Mono', monospace",
                      fontSize: '9.5px',
                      fontWeight: 800,
                      padding: '2px 6px',
                      borderRadius: '4px',
                      background: '#EEF2FF',
                      color: '#4F46E5',
                      border: '1px solid #C7D2FE',
                      textTransform: 'uppercase',
                    }}>
                      YOU
                    </span>
                  )}
                  <span className="team-member-role" style={{
                    fontFamily: "'JetBrains Mono', monospace",
                    fontSize: '9.5px',
                    fontWeight: 800,
                    padding: '2px 6px',
                    borderRadius: '4px',
                    background: member.isCaptain ? '#FFF1EB' : '#F1F5F9',
                    color: member.isCaptain ? '#FF5500' : '#475569',
                    border: `1px solid ${member.isCaptain ? '#FFD9CC' : '#CBD5E1'}`,
                    textTransform: 'uppercase',
                    display: 'inline-block',
                  }}>
                    {member.isCaptain ? 'CAPTAIN' : 'MEMBER'}
                  </span>
                </div>
                <div style={{ fontSize: '12.5px', color: '#64748B', marginTop: '2px', textTransform: 'none', fontFamily: "'Inter', sans-serif" }}>
                  {member.email} {member.phone ? `• ${member.phone}` : ''}
                </div>
              </div>

              {/* Column 2: College & Degree */}
              <div className="team-member-affiliation" style={{ minWidth: '200px', flex: '1 1 180px' }}>
                <strong style={{ fontSize: '13px', color: '#0B0F19' }}>{affiliationSummary(member)}</strong>
                <div style={{ fontSize: '12px', color: '#64748B', marginTop: '2px', textTransform: 'none', fontFamily: "'Inter', sans-serif" }}>
                </div>
              </div>

              {/* Column 3: Check-in Status */}
              <div style={{ minWidth: '115px' }}>
                <span style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  fontSize: '11px',
                  fontWeight: 700,
                  padding: '3px 8px',
                  borderRadius: '5px',
                  background: consentPending ? '#FFF7ED' : member.checkedInAt ? '#DCFCE7' : '#F1F5F9',
                  color: consentPending ? '#C2410C' : member.checkedInAt ? '#15803D' : '#64748B',
                  border: `1px solid ${consentPending ? '#FED7AA' : member.checkedInAt ? '#86EFAC' : '#CBD5E1'}`,
                  textTransform: 'none',
                }}>
                  {consentPending ? 'Consent pending' : member.checkedInAt ? '✓ Checked In' : 'Pending Arrival'}
                </span>
              </div>

              {/* Column 4: Edit Details Action */}
              <div className="team-member-row-actions" style={{ minWidth: '110px', textAlign: 'right' }}>
                {consentPending ? (
                  isSelf ? (
                    <a href="#privacy" className="btn-builder-white" style={{ padding: '5px 12px', fontSize: '11.5px', fontWeight: 700, borderRadius: '6px' }}>
                      Confirm consent
                    </a>
                  ) : isCaptain ? (
                    <button
                      type="button"
                      className="btn-builder-white"
                      style={{ padding: '5px 12px', fontSize: '11.5px', fontWeight: 700, borderRadius: '6px' }}
                      disabled={generatingLink !== null}
                      onClick={() => shareConsentLink(member)}
                      aria-label={`Copy consent link for ${member.name}`}
                    >
                      {generatingLink === member.id ? 'Copying…' : 'Copy link'}
                    </button>
                  ) : <span style={{ fontSize: '11px', color: '#64748B' }}>Ask captain for link</span>
                ) : !teamEditsEnabled ? null : canEditThisMember ? (
                  <button
                    type="button"
                    onClick={() => startEdit(member)}
                    className="btn-builder-white"
                    style={{
                      padding: '5px 12px',
                      fontSize: '11.5px',
                      fontWeight: 700,
                      borderRadius: '6px',
                      cursor: 'pointer',
                    }}
                  >
                    {isSelf ? 'Edit My Details ✎' : 'Edit Details ✎'}
                  </button>
                ) : (
                  <span style={{ fontSize: '11px', color: '#94A3B8', fontWeight: 600 }}>
                    Captain only
                  </span>
                )}
                {teamEditsEnabled && isCaptain && !member.isCaptain && member.email.trim().toLowerCase() !== cleanCaptainEmail && (
                  <MemberActions team={team} member={member} apiBase={apiBase} token={token} onUpdated={onTeamUpdated} onMessage={setSuccessMsg} />
                )}
              </div>
            </div>
          );
        })}
      </div>

      {teamEditsEnabled && (<>
        <div className="team-tools-heading"><h3>Squad tools</h3><p>Manage members and update squad information.</p></div>
        <div className="team-workspace-tools">
          <TeamJoin apiBase={apiBase} token={token} user={user} teamId={team.id} canManage={isCaptain} onUpdated={onTeamUpdated} />
          <TeamManagement team={team} user={user} token={token} apiBase={apiBase} onUpdated={onTeamUpdated} />
        </div>
      </>)}
      <div className="team-parent-note">
        <div><strong>Participants under 18</strong><p>Bring a signed parent or guardian permission form.</p></div>
        <a href="/parent-form" target="_blank" rel="noreferrer">Open parent form ↗</a>
      </div>

      {/* Edit Member Modal */}
      {teamEditsEnabled && editingMember && (
        <ModalPortal
          isOpen={Boolean(editingMember)}
          onClose={cancelEdit}
          maxWidth="460px"
          ariaLabel={isMemberSelf(editingMember) ? 'Edit Your Profile' : `Edit Teammate Profile (${editingMember.name})`}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '16px 20px', borderBottom: '1px solid #E2E8F0', flexShrink: 0 }}>
            <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 800 }}>
              {isMemberSelf(editingMember) ? 'Edit Your Profile' : `Edit Teammate Profile (${editingMember.name})`}
            </h3>
            <button type="button" onClick={cancelEdit} style={{ background: 'none', border: 'none', fontSize: '18px', cursor: 'pointer', color: '#64748B', padding: '4px 8px' }} aria-label="Close dialog">✕</button>
          </div>

          <form onSubmit={handleSaveEdit} style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, margin: 0 }}>
            <div style={{ padding: '20px', overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>Full Name *</label>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  required
                  minLength={2}
                  maxLength={70}
                  style={{ width: '100%', padding: '8px 10px', border: '1px solid #CBD5E1', borderRadius: '6px', fontSize: '13px', boxSizing: 'border-box' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>Phone Number (10 Digits)</label>
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  pattern="[6-9][0-9]{9}"
                  value={editPhone}
                  onChange={(e) => setEditPhone(sanitizePhone(e.target.value))}
                  placeholder="9876543210"
                  style={{ width: '100%', padding: '8px 10px', border: '1px solid #CBD5E1', borderRadius: '6px', fontSize: '13px', boxSizing: 'border-box' }}
                />
              </div>

              <AffiliationFields apiBase={apiBase} value={{ participantStatus: editStatus, college: editCollege, collegeId: editCollegeId, degree: editDegree, graduationYear: editGradYear, organization: editOrganization, jobRole: editJobRole }} onChange={changes => {
                if (changes.participantStatus !== undefined) setEditStatus(changes.participantStatus);
                if (changes.college !== undefined) setEditCollege(changes.college || '');
                if ('collegeId' in changes) setEditCollegeId(changes.collegeId || undefined);
                if (changes.degree !== undefined) setEditDegree(changes.degree || '');
                if (changes.graduationYear !== undefined) setEditGradYear(Number(changes.graduationYear));
                if (changes.organization !== undefined) setEditOrganization(changes.organization || '');
                if (changes.jobRole !== undefined) setEditJobRole(changes.jobRole || '');
              }} />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', borderTop: '1px solid #E2E8F0', padding: '14px 20px', background: '#F8FAFC', flexShrink: 0 }}>
              <button
                type="button"
                onClick={cancelEdit}
                className="btn-builder-white"
                style={{ padding: '6px 14px', fontSize: '12px' }}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="btn-builder-orange"
                style={{ padding: '6px 16px', fontSize: '12px' }}
              >
                {saving ? 'Saving…' : 'Save Changes'}
              </button>
            </div>
          </form>
        </ModalPortal>
      )}

      {/* Add Member Modal */}
      {teamEditsEnabled && isAddingMember && (
        <ModalPortal
          isOpen={isAddingMember}
          onClose={() => setIsAddingMember(false)}
          maxWidth="460px"
          ariaLabel="Add New Teammate"
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '16px 20px', borderBottom: '1px solid #E2E8F0', flexShrink: 0 }}>
            <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 800 }}>Add New Teammate</h3>
            <button type="button" onClick={() => setIsAddingMember(false)} style={{ background: 'none', border: 'none', fontSize: '18px', cursor: 'pointer', color: '#64748B', padding: '4px 8px' }} aria-label="Close dialog">✕</button>
          </div>

          <form onSubmit={handleAddMember} style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, margin: 0 }}>
            <div style={{ padding: '20px', overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>Full Name *</label>
                <input
                  type="text"
                  value={addName}
                  onChange={(e) => setAddName(e.target.value)}
                  placeholder="e.g. Rahul Sharma"
                  required
                  minLength={2}
                  maxLength={70}
                  style={{ width: '100%', padding: '8px 10px', border: '1px solid #CBD5E1', borderRadius: '6px', fontSize: '13px', boxSizing: 'border-box' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>Email Address *</label>
                <input
                  type="email"
                  value={addEmail}
                  onChange={(e) => setAddEmail(e.target.value)}
                  placeholder="rahul@college.edu"
                  required
                  style={{ width: '100%', padding: '8px 10px', border: '1px solid #CBD5E1', borderRadius: '6px', fontSize: '13px', boxSizing: 'border-box' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>Phone Number *</label>
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  pattern="[6-9][0-9]{9}"
                  value={addPhone}
                  onChange={(e) => setAddPhone(sanitizePhone(e.target.value))}
                  placeholder="9876543210"
                  required
                  style={{ width: '100%', padding: '8px 10px', border: '1px solid #CBD5E1', borderRadius: '6px', fontSize: '13px', boxSizing: 'border-box' }}
                />
              </div>

              <AffiliationFields apiBase={apiBase} value={{ participantStatus: addStatus, college: addCollege, collegeId: addCollegeId, degree: addDegree, graduationYear: addGradYear, organization: addOrganization, jobRole: addJobRole }} onChange={changes => {
                if (changes.participantStatus !== undefined) setAddStatus(changes.participantStatus);
                if (changes.college !== undefined) setAddCollege(changes.college || '');
                if ('collegeId' in changes) setAddCollegeId(changes.collegeId || undefined);
                if (changes.degree !== undefined) setAddDegree(changes.degree || '');
                if (changes.graduationYear !== undefined) setAddGradYear(Number(changes.graduationYear));
                if (changes.organization !== undefined) setAddOrganization(changes.organization || '');
                if (changes.jobRole !== undefined) setAddJobRole(changes.jobRole || '');
              }} />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', borderTop: '1px solid #E2E8F0', padding: '14px 20px', background: '#F8FAFC', flexShrink: 0 }}>
              <button
                type="button"
                onClick={() => setIsAddingMember(false)}
                className="btn-builder-white"
                style={{ padding: '6px 14px', fontSize: '12px' }}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="btn-builder-orange"
                style={{ padding: '6px 16px', fontSize: '12px' }}
              >
                {saving ? 'Adding…' : 'Add Teammate'}
              </button>
            </div>
          </form>
        </ModalPortal>
      )}
    </section>
  );
}

function Detail({ label, value }: { label: string; value?: string }) {
  return (
    <div>
      <span>{label}</span>
      <strong>{value || '—'}</strong>
    </div>
  );
}
