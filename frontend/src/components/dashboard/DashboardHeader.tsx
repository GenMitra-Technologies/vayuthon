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
          {currentSection === 'team' && 'Squad & Team Roster'}
          {currentSection === 'payment' && 'Registration Fee & Payment Status'}
          {currentSection === 'checkinPass' && 'Physical Campus Check-in Pass'}
          {currentSection === 'register' && 'Register Squad'}
          {currentSection === 'deliverables' && 'Project Deliverables & Repository'}
          {currentSection === 'presentation' && 'Live Presentation & Peer Ranking'}
          {currentSection === 'judge' && 'Judge Evaluation Overview'}
          {currentSection === 'judgeQueue' && 'Jury Evaluation Queue'}
          {currentSection === 'mentor' && 'Mentor Technical Advisory Overview'}
          {currentSection === 'mentorTeams' && 'Assigned Builder Squads'}
          {currentSection === 'volunteer' && 'Volunteer Arrival Desk Overview'}
          {currentSection === 'volunteerScan' && 'QR Check-in Scanner'}
          {currentSection === 'volunteerVisitors' && 'Visitor Pass Verification'}
          {currentSection === 'volunteerRoster' && 'Arrival Attendance Roster'}
          {currentSection === 'onboarder' && 'Onboarder Desk: Captain Accounts'}
          {currentSection === 'onboarderOverview' && 'Onboarder Desk Overview'}
          {currentSection === 'onboarderPayments' && 'On-Site Squad Payment Collection'}
          {currentSection === 'onboarderVisitors' && 'On-Site Visitor Registration'}
          {currentSection === 'onboarderVisitorList' && 'Registered Visitor Directory'}
          {currentSection === 'onboarderCollections' && 'Visitor Payment Collections'}
          {currentSection === 'coordinator' && 'Operations Coordination Desk'}
          {currentSection === 'coordinatorTasks' && 'Coordination Task Queue'}
          {currentSection === 'coordinatorIncidents' && 'Incident Management Desk'}
          {currentSection === 'coordinatorContent' && 'Event Content & Schedule Desk'}
          {currentSection === 'admin' && 'Admin & Access Control'}
        </h1>
        <p className="dash-subtitle">
          {currentSection === 'squad' && (team
            ? `${team.problemStatementTitle} • ${team.solutionMedium?.toUpperCase()} Track`
            : 'View your squad details, member roster, and project submission.'
          )}
          {currentSection === 'team' && 'Manage team member details, emergency contacts, and squad credentials.'}
          {currentSection === 'payment' && 'Verify entry fee transaction details and download registration receipt.'}
          {currentSection === 'checkinPass' && 'Show this QR code at campus entry to receive builder badges and kits.'}
          {currentSection === 'register' && 'Form your squad and enter the hackathon in 3 simple steps.'}
          {currentSection === 'deliverables' && 'Submit your GitHub codebase, demo video, live deployment, and stack details for evaluation.'}
          {currentSection === 'presentation' && 'Confidential peer evaluation and stage showcase for active presentations.'}
          {currentSection === 'judge' && 'Review jury evaluation status and assigned submissions.'}
          {currentSection === 'judgeQueue' && 'Review assigned squad submissions and enter rubrics scores.'}
          {currentSection === 'mentor' && 'Inspect builder architectures, review code repos, and provide technical guidance.'}
          {currentSection === 'mentorTeams' && 'Review codebase submissions and guidance logs for your assigned squads.'}
          {currentSection === 'volunteer' && 'Verify builder on-site check-in, distribute event kits, and provide logistics support.'}
          {currentSection === 'volunteerScan' && 'Scan builder check-in QR passes at the arrival gate.'}
          {currentSection === 'volunteerVisitors' && 'Verify visitor passes and issue guest credentials.'}
          {currentSection === 'volunteerRoster' && 'Track confirmed physical check-ins and pending arrivals.'}
          {currentSection === 'onboarder' && 'Assist walk-in captains with account creation and team setups.'}
          {currentSection === 'onboarderOverview' && 'Monitor walk-in registration velocity and desk transactions.'}
          {currentSection === 'onboarderPayments' && 'Collect and verify on-site squad entry payments.'}
          {currentSection === 'onboarderVisitors' && 'Issue visitor passes and register campus guests.'}
          {currentSection === 'onboarderVisitorList' && 'Directory of all campus visitors and badge records.'}
          {currentSection === 'onboarderCollections' && 'Reconciliation logs for cash and UPI visitor fees.'}
          {currentSection === 'coordinator' && 'Monitor operational health, station staffing, and event flow.'}
          {currentSection === 'coordinatorTasks' && 'Operational action items and team task checklists.'}
          {currentSection === 'coordinatorIncidents' && 'Track and escalate on-ground issues and venue alerts.'}
          {currentSection === 'coordinatorContent' && 'Curate announcements, schedule updates, and hackathon media.'}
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
