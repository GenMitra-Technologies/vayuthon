import { useEffect, useState } from 'react';
import type { AdminRegistrationSummary, AdminSubView, AdminOverviewRequestCounts } from '../../types';
import { mediumColors, roleColors } from './admin-record-colors';
import './admin-mobile-cards.css';

interface OverviewSquad {
  id: string;
  teamName: string;
  medium: string;
  status: string;
  captain?: { name: string };
  participantCount: number;
  participants?: readonly unknown[];
  payment?: { status?: string } | null;
}

function isConfirmed(team: OverviewSquad) {
  return ['confirmed', 'checked_in'].includes(team.status) || ['success', 'paid', 'captured'].includes(team.payment?.status || '');
}

interface RegistrationStatsProps {
  adminRegistrations: OverviewSquad[];
  registrationSummary?: AdminRegistrationSummary;
  isSuperAdmin: boolean;
  totalUserCount: number;
}

export function AdminRegistrationStats({
  adminRegistrations,
  registrationSummary,
  isSuperAdmin,
  totalUserCount,
}: RegistrationStatsProps) {
  const totalSquads = registrationSummary?.totalSquads ?? adminRegistrations.length;
  let totalBuilders = 0;
  let hardwareHybridCount = 0;
  let softwareCount = 0;
  let confirmedCount = 0;

  if (registrationSummary) {
    ({ totalBuilders, hardwareHybridCount, softwareCount, confirmedCount } = registrationSummary);
  } else adminRegistrations.forEach((team) => {
    totalBuilders += team.participantCount || team.participants?.length || 0;
    if (team.medium === 'hardware' || team.medium === 'hybrid') {
      hardwareHybridCount++;
    }
    if (team.medium === 'software') {
      softwareCount++;
    }
    if (isConfirmed(team)) {
      confirmedCount++;
    }
  });

  return (
    <div style={{
      display: 'grid',
      gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
      gap: '10px',
    }}>
      <div style={{
        background: '#FFFFFF',
        border: '1px solid #CBD5E1',
        borderRadius: '10px',
        padding: '12px 14px',
        boxShadow: '2px 2px 0 #0B0F19',
      }}>
        <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '10px', color: '#64748B', fontWeight: 700 }}>
          TOTAL SQUADS
        </div>
        <div style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '18px', fontWeight: 800, color: '#0B0F19', marginTop: '2px' }}>
          {totalSquads}
        </div>
        <div style={{ fontSize: '10.5px', color: '#059669', fontWeight: 600, marginTop: '2px' }}>
          ✓ {confirmedCount} Confirmed
        </div>
      </div>

      <div style={{
        background: '#FFFFFF',
        border: '1px solid #CBD5E1',
        borderRadius: '10px',
        padding: '12px 14px',
        boxShadow: '2px 2px 0 #0B0F19',
      }}>
        <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '10px', color: '#64748B', fontWeight: 700 }}>
          CONFIRMED BUILDERS
        </div>
        <div style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '18px', fontWeight: 800, color: '#10B981', marginTop: '2px' }}>
          {totalBuilders}
        </div>
        <div style={{ fontSize: '10.5px', color: '#64748B', marginTop: '2px' }}>
          Across all squads
        </div>
      </div>

      <div style={{
        background: '#FFFFFF',
        border: '1px solid #CBD5E1',
        borderRadius: '10px',
        padding: '12px 14px',
        boxShadow: '2px 2px 0 #0B0F19',
      }}>
        <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '10px', color: '#64748B', fontWeight: 700 }}>
          HARDWARE / HYBRID
        </div>
        <div style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '18px', fontWeight: 800, color: '#FF5500', marginTop: '2px' }}>
          {hardwareHybridCount}
        </div>
        <div style={{ fontSize: '10.5px', color: '#64748B', marginTop: '2px' }}>
          {softwareCount} Software AI
        </div>
      </div>

      {isSuperAdmin && (
        <div style={{
          background: '#FFFFFF',
          border: '1px solid #CBD5E1',
          borderRadius: '10px',
          padding: '12px 14px',
          boxShadow: '2px 2px 0 #0B0F19',
        }}>
          <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '10px', color: '#64748B', fontWeight: 700 }}>
            REGISTERED ACCOUNTS
          </div>
          <div style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '18px', fontWeight: 800, color: '#4F46E5', marginTop: '2px' }}>
            {totalUserCount}
          </div>
          <div style={{ fontSize: '10.5px', color: '#64748B', marginTop: '2px' }}>
            Platform users
          </div>
        </div>
      )}

      <div style={{
        background: '#FFFFFF',
        border: '1px solid #CBD5E1',
        borderRadius: '10px',
        padding: '12px 14px',
        boxShadow: '2px 2px 0 #0B0F19',
      }}>
        <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '10px', color: '#64748B', fontWeight: 700 }}>
          EDITION
        </div>
        <div style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '16px', fontWeight: 800, color: '#0B0F19', marginTop: '3px' }}>
          VAYUTHON 2026
        </div>
        <div style={{ fontSize: '10px', color: '#10B981', fontWeight: 700, fontFamily: "'JetBrains Mono', monospace" }}>
          ● RUNTIME ACTIVE
        </div>
      </div>
    </div>
  );
}

interface AdminOverviewProps extends RegistrationStatsProps {
  apiBase: string;
  token?: string | null;
  requestCounts?: AdminOverviewRequestCounts;
  adminUsers: { id: string; role: string; fullName?: string; email?: string }[];
  setActiveSubView: (view: AdminSubView) => void;
  onPendingRegistrations: () => void;
}

export default function AdminOverview({
  adminRegistrations,
  registrationSummary,
  isSuperAdmin,
  totalUserCount,
  apiBase,
  token,
  requestCounts,
  adminUsers,
  setActiveSubView,
  onPendingRegistrations,
}: AdminOverviewProps) {
  const totalSquads = registrationSummary?.totalSquads ?? adminRegistrations.length;
  const confirmedCount = registrationSummary?.confirmedCount ?? adminRegistrations.filter(isConfirmed).length;
  const [pendingAccommodation, setPendingAccommodation] = useState<number | null>(requestCounts?.accommodationPending ?? null);
  const [activeWaitlist, setActiveWaitlist] = useState<number | null>(requestCounts?.waitlistActive ?? null);
  const [pendingAmbassadors, setPendingAmbassadors] = useState<number | null>(requestCounts?.ambassadorPending ?? null);

  useEffect(() => {
    if (!requestCounts) return;
    setPendingAccommodation(requestCounts.accommodationPending);
    setPendingAmbassadors(requestCounts.ambassadorPending);
    setActiveWaitlist(requestCounts.waitlistActive ?? null);
  }, [requestCounts]);

  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    let inFlight = false;
    const refreshCounts = async () => {
      if (document.visibilityState !== 'visible' || inFlight) return;
      inFlight = true;
      try {
        const response = await fetch(`${apiBase}/api/admin/registrations?view=overview`, {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]),
          cache: 'no-store', headers: { Authorization: `Bearer ${token}` },
        });
        if (!response.ok) return;
        const data = await response.json();
        if (controller.signal.aborted || !data.requestCounts) return;
        setPendingAccommodation(data.requestCounts.accommodationPending ?? null);
        setPendingAmbassadors(data.requestCounts.ambassadorPending ?? null);
        setActiveWaitlist(data.requestCounts.waitlistActive ?? null);
      } catch {
        // Keep the last known counts visible if a refresh is temporarily unavailable.
      } finally {
        inFlight = false;
      }
    };
    const interval = window.setInterval(() => void refreshCounts(), 60_000);
    return () => {
      controller.abort();
      window.clearInterval(interval);
    };
  }, [apiBase, token]);

  return (
    <>
      <AdminRegistrationStats adminRegistrations={adminRegistrations} registrationSummary={registrationSummary} isSuperAdmin={isSuperAdmin} totalUserCount={totalUserCount} />
      <section className="dash-card" aria-labelledby="admin-needs-attention">
        <h2 id="admin-needs-attention" className="dash-panel-title">Needs attention</h2>
        <div className="admin-overview-alerts__actions">
          <button type="button" className="btn-builder-white" onClick={onPendingRegistrations}>Registrations</button>
          <button type="button" className="btn-builder-white" onClick={() => setActiveSubView('submissions')}>Submissions</button>
          <a className="btn-builder-white" href="#admin/complaints?tab=incidents">Incidents</a>
          {token && <a className="btn-builder-white admin-overview-alerts__request" href="#admin/registrationFollowUp?tab=waitlist"
            aria-label={`Waitlist: ${activeWaitlist === null ? 'count unavailable' : `${activeWaitlist} waiting`}`}
            style={activeWaitlist ? { borderColor: '#F97316', background: '#FFF7ED' } : undefined}>
            Waitlist · <span aria-live="polite" style={activeWaitlist ? { color: '#C2410C', fontWeight: 800 } : undefined}>
              {activeWaitlist === null ? '…' : activeWaitlist}
            </span>
          </a>}
          <button type="button" className="btn-builder-white admin-overview-alerts__request" aria-label={`Accommodation requests: ${pendingAccommodation === null ? 'count unavailable' : `${pendingAccommodation} pending`}`} style={pendingAccommodation ? { borderColor: '#F97316', background: '#FFF7ED' } : undefined} onClick={() => setActiveSubView('accommodation')}>
            Stay · <span aria-live="polite" style={pendingAccommodation ? { color: '#C2410C', fontWeight: 800 } : undefined}>
              {pendingAccommodation === null ? '…' : pendingAccommodation}
            </span>
          </button>
          <button type="button" className="btn-builder-white admin-overview-alerts__request" aria-label={`Ambassador applications: ${pendingAmbassadors === null ? 'count unavailable' : `${pendingAmbassadors} pending`}`} style={pendingAmbassadors ? { borderColor: '#F97316', background: '#FFF7ED' } : undefined} onClick={() => {
            setActiveSubView('referrals');
            window.location.hash = '#admin/referrals?tab=ambassadors';
          }}>
            Ambassadors · <span aria-live="polite" style={pendingAmbassadors ? { color: '#C2410C', fontWeight: 800 } : undefined}>
              {pendingAmbassadors === null ? '…' : pendingAmbassadors}
            </span>
          </button>
        </div>
      </section>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        {/* Quick Actions Shortcuts */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
          gap: '12px',
        }}>
          <button
            type="button"
            onClick={() => setActiveSubView('squads')}
            style={{
              background: '#FFFFFF',
              border: '1px solid #CBD5E1',
              borderRadius: '10px',
              padding: '14px 16px',
              textAlign: 'left',
              boxShadow: '2px 2px 0 #0B0F19',
              cursor: 'pointer',
              transition: 'transform 0.1s ease',
            }}
          >
            <div style={{ fontSize: '18px', marginBottom: '4px' }}>📁</div>
            <div style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '14px', fontWeight: 800, color: '#0B0F19' }}>
              Squads Pipeline
            </div>
            <div style={{ fontSize: '11px', color: '#64748B', marginTop: '2px' }}>
              {totalSquads} squads registered ({confirmedCount} confirmed) →
            </div>
          </button>

          {isSuperAdmin && (
            <button
              type="button"
              onClick={() => setActiveSubView('users')}
              style={{
                background: '#FFFFFF',
                border: '1px solid #CBD5E1',
                borderRadius: '10px',
                padding: '14px 16px',
                textAlign: 'left',
                boxShadow: '2px 2px 0 #0B0F19',
                cursor: 'pointer',
                transition: 'transform 0.1s ease',
              }}
            >
              <div style={{ fontSize: '18px', marginBottom: '4px' }}>🛡️</div>
              <div style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '14px', fontWeight: 800, color: '#0B0F19' }}>
                User Permissions
              </div>
              <div style={{ fontSize: '11px', color: '#64748B', marginTop: '2px' }}>
                {totalUserCount} platform user accounts →
              </div>
            </button>
          )}

          <button
            type="button"
            onClick={() => setActiveSubView('config')}
            style={{
              background: '#FFFFFF',
              border: '1px solid #CBD5E1',
              borderRadius: '10px',
              padding: '14px 16px',
              textAlign: 'left',
              boxShadow: '2px 2px 0 #0B0F19',
              cursor: 'pointer',
              transition: 'transform 0.1s ease',
            }}
          >
            <div style={{ fontSize: '18px', marginBottom: '4px' }}>⚙️</div>
            <div style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '14px', fontWeight: 800, color: '#0B0F19' }}>
              Event Config
            </div>
            <div style={{ fontSize: '11px', color: '#64748B', marginTop: '2px' }}>
              Registration toggle & submission cutoff →
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveSubView('announcements')}
            style={{
              background: '#FFFFFF',
              border: '1px solid #CBD5E1',
              borderRadius: '10px',
              padding: '14px 16px',
              textAlign: 'left',
              boxShadow: '2px 2px 0 #0B0F19',
              cursor: 'pointer',
              transition: 'transform 0.1s ease',
            }}
          >
            <div style={{ fontSize: '18px', marginBottom: '4px' }}>📢</div>
            <div style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '14px', fontWeight: 800, color: '#0B0F19' }}>
              Live Announcements
            </div>
            <div style={{ fontSize: '11px', color: '#64748B', marginTop: '2px' }}>
              Broadcast live alerts & ticker updates →
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveSubView('redemptions')}
            style={{
              background: '#FFFFFF',
              border: '1px solid #CBD5E1',
              borderRadius: '10px',
              padding: '14px 16px',
              textAlign: 'left',
              boxShadow: '2px 2px 0 #0B0F19',
              cursor: 'pointer',
              transition: 'transform 0.1s ease',
            }}
          >
            <div style={{ fontSize: '18px', marginBottom: '4px' }}>🍽️</div>
            <div style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '14px', fontWeight: 800, color: '#0B0F19' }}>
              Food & Swag Setup
            </div>
            <div style={{ fontSize: '11px', color: '#64748B', marginTop: '2px' }}>
              Configure perks per plan, stations & live claims →
            </div>
          </button>
        </div>

        {/* 2-Column Overview: Recent Squads + Recent Users */}
        <div className="admin-overview-recents">
          {/* Recent Squads Summary */}
          <div style={{
            background: '#FFFFFF',
            border: '1px solid #CBD5E1',
            borderRadius: '12px',
            padding: '16px',
            boxShadow: '3px 3px 0 #0B0F19',
          }}>
            <div className="admin-overview-recent-heading">
              <h3 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '15px', fontWeight: 800, margin: 0 }}>
                Recent Squad Registrations
              </h3>
              <button
                type="button"
                onClick={() => setActiveSubView('squads')}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#FF5500',
                  fontSize: '11.5px',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                View All ({totalSquads}) →
              </button>
            </div>

            {adminRegistrations.length === 0 ? (
              <div style={{ padding: '24px', textAlign: 'center', color: '#64748B', fontSize: '13px' }}>
                No squads registered yet.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {adminRegistrations.slice(0, 4).map((sq) => {
                  const mCol = mediumColors[sq.medium] || mediumColors.software;
                  return (
                    <div
                      key={sq.id}
                      className="admin-overview-recent-row"
                      style={{
                        padding: '10px 12px',
                        background: '#F8FAFC',
                        borderRadius: '8px',
                        border: '1px solid #E2E8F0',
                      }}
                    >
                      <div className="admin-overview-recent-identity">
                        <div style={{ fontWeight: 700, fontSize: '13px', color: '#0B0F19' }}>
                          {sq.teamName}
                        </div>
                        <div style={{ fontSize: '11px', color: '#64748B' }}>
                          Captain: {sq.captain?.name} &bull; {sq.participantCount} builders
                        </div>
                      </div>
                      <div className="admin-overview-recent-badges">
                        <span style={{
                          fontSize: '9.5px',
                          fontWeight: 700,
                          padding: '2px 6px',
                          borderRadius: '4px',
                          background: mCol.bg,
                          color: mCol.text,
                          textTransform: 'uppercase',
                        }}>
                          {(sq.medium || 'Unknown track').replaceAll('_', ' ')}
                        </span>
                        <span style={{
                          fontSize: '9.5px',
                          fontWeight: 700,
                          padding: '2px 6px',
                          borderRadius: '4px',
                          background: sq.status === 'confirmed' ? '#ECFDF5' : '#FEF3C7',
                          color: sq.status === 'confirmed' ? '#059669' : '#D97706',
                          textTransform: 'uppercase',
                        }}>
                          {sq.status === 'pending_payment' ? 'Payment pending' : (sq.status || 'Unknown status').replaceAll('_', ' ')}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Recent Registered Platform Users (Super Admin only) */}
          {isSuperAdmin && (
            <div style={{
              background: '#FFFFFF',
              border: '1px solid #CBD5E1',
              borderRadius: '12px',
              padding: '16px',
              boxShadow: '3px 3px 0 #0B0F19',
            }}>
              <div className="admin-overview-recent-heading">
                <h3 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '15px', fontWeight: 800, margin: 0 }}>
                  Recent Platform Users
                </h3>
                <button
                  type="button"
                  onClick={() => setActiveSubView('users')}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: '#FF5500',
                    fontSize: '11.5px',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  Manage Users ({totalUserCount}) →
                </button>
              </div>

              {adminUsers.length === 0 ? (
                <div style={{ padding: '24px', textAlign: 'center', color: '#64748B', fontSize: '13px' }}>
                  No users recorded yet.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {adminUsers.slice(0, 4).map((u) => {
                    const rCol = roleColors[u.role] || roleColors.participant;
                    return (
                      <div
                        key={u.id}
                        className="admin-overview-recent-row"
                        style={{
                          padding: '10px 12px',
                          background: '#F8FAFC',
                          borderRadius: '8px',
                          border: '1px solid #E2E8F0',
                        }}
                      >
                        <div className="admin-overview-recent-identity">
                          <div style={{ fontWeight: 700, fontSize: '13px', color: '#0B0F19' }}>
                            {u.fullName || 'Anonymous'}
                          </div>
                          <div style={{ fontSize: '11px', color: '#64748B' }}>
                            {u.email}
                          </div>
                        </div>
                        <span style={{
                          fontSize: '9.5px',
                          fontWeight: 700,
                          padding: '2px 8px',
                          borderRadius: '4px',
                          background: rCol.bg,
                          color: rCol.text,
                          border: `1px solid ${rCol.border}`,
                          textTransform: 'uppercase',
                        }}>
                          {(u.role || 'Unknown role').replaceAll('_', ' ')}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
