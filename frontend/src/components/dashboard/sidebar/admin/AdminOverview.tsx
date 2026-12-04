import { useEffect, useState } from 'react';
import type { AdminRegistrationSummary, AdminSubView } from '../../types';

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

    </div>
  );
}

interface AdminOverviewProps extends RegistrationStatsProps {
  apiBase: string;
  token?: string | null;
  requestCounts?: { accommodationPending: number | null; ambassadorPending: number | null };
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
  setActiveSubView,
  onPendingRegistrations,
}: AdminOverviewProps) {
  const [pendingAccommodation, setPendingAccommodation] = useState<number | null>(requestCounts?.accommodationPending ?? null);
  const [pendingAmbassadors, setPendingAmbassadors] = useState<number | null>(requestCounts?.ambassadorPending ?? null);

  useEffect(() => {
    if (!requestCounts) return;
    setPendingAccommodation(requestCounts.accommodationPending);
    setPendingAmbassadors(requestCounts.ambassadorPending);
  }, [requestCounts]);

  useEffect(() => {
    if (!token) return;
    let active = true;
    const refreshCounts = async () => {
      try {
        const response = await fetch(`${apiBase}/api/admin/registrations?view=overview`, {
          cache: 'no-store', headers: { Authorization: `Bearer ${token}` },
        });
        if (!response.ok) return;
        const data = await response.json();
        if (!active || !data.requestCounts) return;
        setPendingAccommodation(data.requestCounts.accommodationPending ?? null);
        setPendingAmbassadors(data.requestCounts.ambassadorPending ?? null);
      } catch {
        // Keep the last known counts visible if a refresh is temporarily unavailable.
      }
    };
    const interval = window.setInterval(() => void refreshCounts(), 60_000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [apiBase, token]);

  const attentionItems = [
    { label: 'Pending registrations', detail: 'Review registrations and payment status', action: onPendingRegistrations },
    { label: 'Project submissions', detail: 'Review submitted projects', action: () => setActiveSubView('submissions') },
    { label: 'Incidents', detail: 'Review reported event incidents', action: () => { window.location.hash = '#admin/complaints?tab=incidents'; } },
    { label: 'Accommodation requests', detail: pendingAccommodation === null ? 'Count unavailable' : `${pendingAccommodation} waiting`, action: () => setActiveSubView('accommodation') },
    { label: 'Ambassador applications', detail: pendingAmbassadors === null ? 'Count unavailable' : `${pendingAmbassadors} waiting`, action: () => { setActiveSubView('referrals'); window.location.hash = '#admin/referrals?tab=ambassadors'; } },
  ];

  return (
    <div className="admin-home-simple">
      <AdminRegistrationStats
        adminRegistrations={adminRegistrations}
        registrationSummary={registrationSummary}
        isSuperAdmin={isSuperAdmin}
        totalUserCount={totalUserCount}
      />
      <section className="dash-card admin-home-attention" aria-labelledby="admin-needs-attention">
        <h2 id="admin-needs-attention" className="dash-panel-title">Needs attention</h2>
        <p className="dashboard-panel-copy">Open the item you need to handle. Other tools are grouped in the sidebar.</p>
        <div className="admin-home-task-list">
          {attentionItems.map((item) => (
            <button key={item.label} type="button" className="admin-home-task" onClick={item.action}>
              <span><strong>{item.label}</strong><small>{item.detail}</small></span>
              <span aria-hidden="true">Open →</span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
