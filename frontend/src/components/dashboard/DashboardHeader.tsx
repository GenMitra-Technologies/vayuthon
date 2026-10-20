import React from 'react';
import type { TeamData, DashboardTab } from './types';

interface DashboardHeaderProps {
  activeTab: DashboardTab;
  team: TeamData | null;
}

export default function DashboardHeader({ activeTab, team }: DashboardHeaderProps) {
  return (
    <div className="dash-header-card">
      <div>
        <h1 className="dash-title">
          {activeTab === 'squad' && (team ? team.teamName : 'Squad Hub')}
          {activeTab === 'register' && 'Register Squad'}
          {activeTab === 'judge' && 'Judge Evaluation Suite'}
          {activeTab === 'mentor' && 'Mentor Technical Advisory Desk'}
          {activeTab === 'volunteer' && 'Volunteer Ops & Check-In Desk'}
          {activeTab === 'admin' && 'Admin & Access Control'}
        </h1>
        <p className="dash-subtitle">
          {activeTab === 'squad' && (team
            ? `${team.problemStatementTitle} • ${team.solutionMedium?.toUpperCase()} Track`
            : 'View your squad details, member roster, and project submission.'
          )}
          {activeTab === 'register' && 'Form your squad and enter the hackathon in 3 simple steps.'}
          {activeTab === 'judge' && 'Review squad submissions and assign scores across standardized rubrics.'}
          {activeTab === 'mentor' && 'Inspect builder architectures, review code repos, and provide technical guidance.'}
          {activeTab === 'volunteer' && 'Verify builder on-site check-in, distribute event kits, and provide logistics support.'}
          {activeTab === 'admin' && 'Manage registered users, update permissions, and oversee the hackathon.'}
        </p>
      </div>

      {activeTab === 'squad' && team && (
        <span style={{
          fontSize: '11px',
          fontWeight: 700,
          fontFamily: "'Fira Code', monospace",
          padding: '4px 10px',
          borderRadius: '6px',
          background: '#ECFDF5',
          border: '1px solid #A7F3D0',
          color: '#065F46',
          display: 'inline-flex',
          alignItems: 'center',
          gap: '6px',
        }}>
          <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: '#10B981' }}></span>
          CONFIRMED SQUAD
        </span>
      )}
    </div>
  );
}
