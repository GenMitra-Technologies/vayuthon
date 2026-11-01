import MemberLinks from '../../privacy/MemberLinks';
import React, { useState } from 'react';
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
  apiBase?: string;
  token?: string | null;
  user?: AuthUser | null;
  onTeamUpdated?: () => void;
}

export default function TeamWorkspace({ team, apiBase = '', token, user, onTeamUpdated }: TeamWorkspaceProps) {
  const [createdLinks, setCreatedLinks] = useState<any[]>([]);
  const [editingMember, setEditingMember] = useState<TeamParticipant | null>(null);
  const [isAddingMember, setIsAddingMember] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Form fields for editing
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editCollege, setEditCollege] = useState('');
  const [editDegree, setEditDegree] = useState('');
  const [editGradYear, setEditGradYear] = useState<number>(2026);

  // Form fields for adding
  const [addName, setAddName] = useState('');
  const [addEmail, setAddEmail] = useState('');
  const [addPhone, setAddPhone] = useState('');
  const [addCollege, setAddCollege] = useState('');
  const [addDegree, setAddDegree] = useState('');
  const [addGradYear, setAddGradYear] = useState<number>(2026);

  if (!team) {
    return (
      <div className="dash-card" style={{ padding: '40px 24px', textAlign: 'center' }}>
        <h2 className="dash-panel-title">No Squad Registered</h2>
        <p className="dash-subtitle">Create or join a squad to view and manage your team roster.</p>
      </div>
    );
  }

  const participants = team.participants || [];
  const cleanUserEmail = user?.email?.trim().toLowerCase();
  const cleanCaptainEmail = team.captain?.email?.trim().toLowerCase();
  const isCaptain = Boolean(
    team.captain?.isMe ||
    user?.role === 'admin' ||
    (cleanUserEmail && cleanCaptainEmail && cleanUserEmail === cleanCaptainEmail)
  );
  const canAddMore = participants.length < 5;

  const isMemberSelf = (m: TeamParticipant | null) => {
    if (!m || !cleanUserEmail || !m.email) return false;
    return cleanUserEmail === m.email.trim().toLowerCase();
  };

  const startEdit = (member: TeamParticipant) => {
    setEditingMember(member);
    setEditName(member.name);
    setEditPhone(member.phone);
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

    const cleanCollege = editCollege.trim();
    if (!cleanCollege || cleanCollege.length < 2) {
      setErrorMsg('College name must be at least 2 characters.');
      return;
    }
    if (cleanCollege.length > 200) {
      setErrorMsg('College name cannot exceed 200 characters.');
      return;
    }

    const cleanDegree = editDegree.trim();
    if (!cleanDegree || cleanDegree.length < 2) {
      setErrorMsg('Degree program must be at least 2 characters.');
      return;
    }
    if (cleanDegree.length > 100) {
      setErrorMsg('Degree program cannot exceed 100 characters.');
      return;
    }

    const gradRes = validateGraduationYear(editGradYear, 'Graduation Year');
    if (!gradRes.valid) {
      setErrorMsg(gradRes.error || 'Invalid graduation year');
      return;
    }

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
          college: cleanCollege,
          degree: cleanDegree,
          graduationYear: Number(editGradYear),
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

    const cleanCollege = addCollege.trim();
    if (!cleanCollege || cleanCollege.length < 2) {
      setErrorMsg('College name must be at least 2 characters.');
      return;
    }
    if (cleanCollege.length > 200) {
      setErrorMsg('College name cannot exceed 200 characters.');
      return;
    }

    const cleanDegree = addDegree.trim();
    if (!cleanDegree || cleanDegree.length < 2) {
      setErrorMsg('Degree program must be at least 2 characters.');
      return;
    }
    if (cleanDegree.length > 100) {
      setErrorMsg('Degree program cannot exceed 100 characters.');
      return;
    }

    const gradRes = validateGraduationYear(addGradYear, 'Graduation Year');
    if (!gradRes.valid) {
      setErrorMsg(gradRes.error || 'Invalid graduation year');
      return;
    }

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
          college: cleanCollege,
          degree: cleanDegree,
          graduationYear: Number(addGradYear),
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to add teammate to squad.');
      }

      if (data.memberLink) setCreatedLinks(v => [...v, data.memberLink]);
      setSuccessMsg(`Added ${addName} to the squad roster!`);
      setIsAddingMember(false);
      setAddName('');
      setAddEmail('');
      setAddPhone('');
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
    <section className="dash-card">
      {isCaptain && <MemberLinks key={createdLinks.length} teamId={team.id} apiBase={apiBase} token={token} initialLinks={createdLinks} />}
      <p><a href="/parent-form" target="_blank" rel="noreferrer">Parent form (for players under 18)</a></p>

      {/* Squad Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <p className="dash-eyebrow">// SQUAD ROSTER</p>
          <h2 className="dash-panel-title">{team.teamName}</h2>
          <p className="dash-subtitle">
            {isCaptain
              ? 'Manage your squad roster, correct participant profiles, and assign team responsibilities.'
              : 'View your squad roster. You can update your own personal profile below. Teammate profiles can be updated by your squad captain.'}
          </p>
        </div>
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <span style={{
            fontFamily: "'JetBrains Mono', monospace",
            fontSize: '11px',
            fontWeight: 800,
            padding: '4px 10px',
            borderRadius: '6px',
            background: '#F1F5F9',
            color: '#334155',
            border: '1px solid #CBD5E1',
          }}>
            {participants.length} / 5 MEMBERS
          </span>
          {isCaptain && canAddMore && (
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
        </div>
      </div>

      {/* Squad Meta Grid (Standard Project UI) */}
      <div className="dash-detail-grid">
        <Detail label="Public ID" value={team.publicId || 'VAYU-2026-SQ'} />
        <Detail label="Challenge" value={team.problemStatementTitle} />
        <Detail label="Track" value={team.solutionMedium?.toUpperCase()} />
        <Detail label="Allocated Desk" value={team.tableNumber || 'Assigned at Check-in'} />
      </div>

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

      {/* Registered Participants Roster (Project UI Line-by-Line) */}
      <div className="dash-roster">
        {participants.map((member) => {
          const isSelf = isMemberSelf(member);
          const canEditThisMember = isCaptain || isSelf;

          return (
            <div
              key={member.id}
              className="dash-roster-row"
              style={{
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '12px',
                padding: '12px 4px',
              }}
            >
              {/* Column 1: Member Name & Email */}
              <div style={{ minWidth: '220px', flex: '1 1 200px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <strong style={{ fontSize: '14px', color: '#0B0F19' }}>{member.name}</strong>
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
                  <span style={{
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
              <div style={{ minWidth: '200px', flex: '1 1 180px' }}>
                <strong style={{ fontSize: '13px', color: '#0B0F19' }}>{member.college || '—'}</strong>
                <div style={{ fontSize: '12px', color: '#64748B', marginTop: '2px', textTransform: 'none', fontFamily: "'Inter', sans-serif" }}>
                  {member.degree || 'Degree'}{member.graduationYear ? ` (${member.graduationYear})` : ''}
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
                  background: member.checkedInAt ? '#DCFCE7' : '#F1F5F9',
                  color: member.checkedInAt ? '#15803D' : '#64748B',
                  border: `1px solid ${member.checkedInAt ? '#86EFAC' : '#CBD5E1'}`,
                  textTransform: 'none',
                }}>
                  {member.checkedInAt ? '✓ Checked In' : 'Pending Arrival'}
                </span>
              </div>

              {/* Column 4: Edit Details Action */}
              <div style={{ minWidth: '110px', textAlign: 'right' }}>
                {canEditThisMember ? (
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
              </div>
            </div>
          );
        })}
      </div>

      {/* Edit Member Modal */}
      {editingMember && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'rgba(11, 15, 25, 0.65)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 9999,
          padding: '20px',
        }}>
          <div style={{
            background: '#FFFFFF',
            border: '2px solid #0B0F19',
            borderRadius: '12px',
            boxShadow: '6px 6px 0 #0B0F19',
            maxWidth: '460px',
            width: '100%',
            padding: '24px',
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 800 }}>
                {isMemberSelf(editingMember) ? 'Edit Your Profile' : `Edit Teammate Profile (${editingMember.name})`}
              </h3>
              <button type="button" onClick={cancelEdit} style={{ background: 'none', border: 'none', fontSize: '18px', cursor: 'pointer', color: '#64748B' }}>✕</button>
            </div>

            <form onSubmit={handleSaveEdit} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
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

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>College / University *</label>
                <input
                  type="text"
                  value={editCollege}
                  onChange={(e) => setEditCollege(e.target.value)}
                  required
                  minLength={2}
                  maxLength={200}
                  style={{ width: '100%', padding: '8px 10px', border: '1px solid #CBD5E1', borderRadius: '6px', fontSize: '13px', boxSizing: 'border-box' }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '8px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>Degree / Branch *</label>
                  <input
                    type="text"
                    value={editDegree}
                    onChange={(e) => setEditDegree(e.target.value)}
                    placeholder="B.Tech CSE"
                    required
                    minLength={2}
                    maxLength={100}
                    style={{ width: '100%', padding: '8px 10px', border: '1px solid #CBD5E1', borderRadius: '6px', fontSize: '13px', boxSizing: 'border-box' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>Grad Year *</label>
                  <input
                    type="number"
                    value={editGradYear}
                    onChange={(e) => setEditGradYear(Number(e.target.value))}
                    min={2024}
                    max={2032}
                    style={{ width: '100%', padding: '8px 10px', border: '1px solid #CBD5E1', borderRadius: '6px', fontSize: '13px', boxSizing: 'border-box' }}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '12px' }}>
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
          </div>
        </div>
      )}

      {/* Add Member Modal */}
      {isAddingMember && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'rgba(11, 15, 25, 0.65)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 9999,
          padding: '20px',
        }}>
          <div style={{
            background: '#FFFFFF',
            border: '2px solid #0B0F19',
            borderRadius: '12px',
            boxShadow: '6px 6px 0 #0B0F19',
            maxWidth: '460px',
            width: '100%',
            padding: '24px',
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 800 }}>Add New Teammate</h3>
              <button type="button" onClick={() => setIsAddingMember(false)} style={{ background: 'none', border: 'none', fontSize: '18px', cursor: 'pointer', color: '#64748B' }}>✕</button>
            </div>

            <form onSubmit={handleAddMember} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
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
                  maxLength={150}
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

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>College / University *</label>
                <input
                  type="text"
                  value={addCollege}
                  onChange={(e) => setAddCollege(e.target.value)}
                  placeholder="e.g. Chalapathi University"
                  required
                  minLength={2}
                  maxLength={200}
                  style={{ width: '100%', padding: '8px 10px', border: '1px solid #CBD5E1', borderRadius: '6px', fontSize: '13px', boxSizing: 'border-box' }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '8px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>Degree / Branch *</label>
                  <input
                    type="text"
                    value={addDegree}
                    onChange={(e) => setAddDegree(e.target.value)}
                    placeholder="B.Tech ECE"
                    required
                    minLength={2}
                    maxLength={100}
                    style={{ width: '100%', padding: '8px 10px', border: '1px solid #CBD5E1', borderRadius: '6px', fontSize: '13px', boxSizing: 'border-box' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>Grad Year *</label>
                  <input
                    type="number"
                    value={addGradYear}
                    onChange={(e) => setAddGradYear(Number(e.target.value))}
                    min={2024}
                    max={2032}
                    style={{ width: '100%', padding: '8px 10px', border: '1px solid #CBD5E1', borderRadius: '6px', fontSize: '13px', boxSizing: 'border-box' }}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '12px' }}>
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
                  {saving ? 'Adding…' : 'Add to Squad'}
                </button>
              </div>
            </form>
          </div>
        </div>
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
