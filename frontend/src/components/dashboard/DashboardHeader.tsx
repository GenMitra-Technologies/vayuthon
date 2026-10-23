import React from 'react';
import type { TeamData, DashboardSection, DashboardTab } from './types';

interface DashboardHeaderProps {
  activeSection?: DashboardSection;
  activeTab?: DashboardTab;
  team: TeamData | null;
}

export default function DashboardHeader({ activeSection, activeTab, team }: DashboardHeaderProps) {
  const currentSection = activeSection || activeTab || 'squad';
  return (
    <div className="dash-header-card">
      <div>
        <h1 className="dash-title">
          {currentSection === 'squad' && (team ? team.teamName : 'Overview')}
          {currentSection === 'register' && 'Register Squad'}
          {currentSection === 'deliverables' && 'Project Deliverables & Repository'}
          {currentSection === 'presentation' && 'Live Presentation & Peer Ranking'}
          {currentSection === 'judge' && 'Judge Evaluation Suite'}
          {currentSection === 'mentor' && 'Mentor Technical Advisory Desk'}
          {currentSection === 'volunteer' && 'Volunteer Ops & Check-In Desk'}
          {currentSection === 'admin' && 'Admin & Access Control'}
        </h1>
        <p className="dash-subtitle">
          {currentSection === 'squad' && (team
            ? `${team.problemStatementTitle} • ${team.solutionMedium?.toUpperCase()} Track`
            : 'View your squad details, member roster, and project submission.'
          )}
          {currentSection === 'register' && 'Form your squad and enter the hackathon in 3 simple steps.'}
          {currentSection === 'deliverables' && 'Submit your GitHub codebase, demo video, live deployment, and stack details for evaluation.'}
          {currentSection === 'presentation' && 'Confidential peer evaluation and stage showcase for active presentations.'}
          {currentSection === 'judge' && 'Review squad submissions and assign scores across standardized rubrics.'}
          {currentSection === 'mentor' && 'Inspect builder architectures, review code repos, and provide technical guidance.'}
          {currentSection === 'volunteer' && 'Verify builder on-site check-in, distribute event kits, and provide logistics support.'}
          {currentSection === 'admin' && 'Manage registered users, update permissions, and oversee the hackathon.'}
        </p>
      </div>

      {currentSection === 'squad' && team && (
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

      {currentSection === 'deliverables' && team?.submission && (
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
          DELIVERABLES SUBMITTED
        </span>
      )}
    </div>
  );
}
