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
          {currentSection === 'team' && 'Team Members & Details'}
          {currentSection === 'payment' && 'Registration Fee & Payment Status'}
          {currentSection === 'checkinPass' && 'Event Pass & Food Tokens'}
          {currentSection === 'mentorTickets' && 'Ask a Mentor for Help'}
          {currentSection === 'credentials' && 'Your Certificates & Badges'}
          {currentSection === 'volunteerRedeem' && 'Food & Swag Check-in'}
          {currentSection === 'deliberation' && 'Final Winners Selection'}
          {currentSection === 'register' && 'Register Your Team'}
          {currentSection === 'deliverables' && 'Project Submission'}
          {currentSection === 'presentation' && 'Live Presentation'}
          {currentSection === 'judge' && 'Judging Overview'}
          {currentSection === 'judgeQueue' && 'Table-by-Table Judging'}
          {currentSection === 'mentor' && 'Mentor Hub'}
          {currentSection === 'mentorTeams' && 'Assigned Teams'}
          {currentSection === 'volunteer' && 'Volunteer Welcome Desk'}
          {currentSection === 'volunteerScan' && 'Scan QR Passes'}
          {currentSection === 'volunteerVisitors' && 'Visitor Pass Check'}
          {currentSection === 'volunteerRoster' && 'Attendance List'}
          {currentSection === 'onboarder' && 'Team Onboarding'}
          {currentSection === 'onboarderOverview' && 'Onboarding Overview'}
          {currentSection === 'onboarderPayments' && 'Team Payment Collection'}
          {currentSection === 'onboarderVisitors' && 'Visitor Registration'}
          {currentSection === 'onboarderVisitorList' && 'Visitor Directory'}
          {currentSection === 'onboarderCollections' && 'Visitor Payment Collections'}
          {currentSection === 'coordinator' && 'Event Coordination'}
          {currentSection === 'coordinatorTasks' && 'Task List'}
          {currentSection === 'coordinatorIncidents' && 'Reported Issues'}
          {currentSection === 'coordinatorContent' && 'Schedule & Announcements'}
          {currentSection === 'admin' && 'Admin & Settings'}
        </h1>
        <p className="dash-subtitle">
          {currentSection === 'squad' && (team
            ? `${team.problemStatementTitle} • ${team.solutionMedium?.toUpperCase()} Track`
            : 'View your team profile, members, and project status.'
          )}
          {currentSection === 'team' && 'View your team members, contact info, and team roles.'}
          {currentSection === 'payment' && 'Check your registration payment status and download receipts.'}
          {currentSection === 'checkinPass' && 'Show this QR code at campus check-in and food counters for meals and goodies.'}
          {currentSection === 'mentorTickets' && 'Need help with code, hardware, or your pitch? Ask a mentor to visit your table.'}
          {currentSection === 'credentials' && 'View and download official participation certificates and track awards.'}
          {currentSection === 'volunteerRedeem' && 'Scan team passes to verify meal tokens and hand out official swag kits.'}
          {currentSection === 'deliberation' && 'Compare top-scoring teams, view judges’ votes, and select the final winners.'}
          {currentSection === 'register' && 'Enter your team details and register for the hackathon in 3 simple steps.'}
          {currentSection === 'deliverables' && 'Submit your GitHub link, demo video, live website, and project description.'}
          {currentSection === 'presentation' && 'Watch presentations and vote for your favorite projects.'}
          {currentSection === 'judge' && 'Check assigned tables and your overall evaluation progress.'}
          {currentSection === 'judgeQueue' && 'Visit each table in order, review prototype demos, and score teams with the quick rubric.'}
          {currentSection === 'mentor' && 'See teams looking for technical guidance and help them solve roadblocks.'}
          {currentSection === 'mentorTeams' && 'Review project ideas and progress for the teams assigned to you.'}
          {currentSection === 'volunteer' && 'Welcome participants, verify check-ins, and hand out event kits.'}
          {currentSection === 'volunteerScan' && 'Scan participant QR passes as they arrive at the venue.'}
          {currentSection === 'volunteerVisitors' && 'Check visitor passes and help guests enter the event.'}
          {currentSection === 'volunteerRoster' && 'See who has arrived and who has not checked in yet.'}
          {currentSection === 'onboarder' && 'Help team leaders create accounts and set up their teams on-site.'}
          {currentSection === 'onboarderOverview' && 'Overview of walk-in registrations and desk activity.'}
          {currentSection === 'onboarderPayments' && 'Collect and record registration fees for teams paying on-site.'}
          {currentSection === 'onboarderVisitors' && 'Register guests and issue visitor passes.'}
          {currentSection === 'onboarderVisitorList' && 'List of all registered visitors and guests.'}
          {currentSection === 'onboarderCollections' && 'Summary of cash and UPI payments collected from visitors.'}
          {currentSection === 'coordinator' && 'Monitor operations, manage staffing, and keep the event running smoothly.'}
          {currentSection === 'coordinatorTasks' && 'Check off daily event tasks and coordinate with the team.'}
          {currentSection === 'coordinatorIncidents' && 'Address on-ground questions, equipment needs, and urgent issues.'}
          {currentSection === 'coordinatorContent' && 'Post live announcements and keep the event schedule up to date.'}
          {currentSection === 'admin' && 'Manage registered accounts, permissions, and event-wide settings.'}
        </p>
      </div>

      {currentSection === 'squad' && team && (
        <span style={{
          fontSize: '11px',
          fontWeight: 700,
          fontFamily: "'JetBrains Mono', monospace",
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
          REGISTERED TEAM
        </span>
      )}

      {currentSection === 'deliverables' && team?.submission && (
        <span style={{
          fontSize: '11px',
          fontWeight: 700,
          fontFamily: "'JetBrains Mono', monospace",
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
          PROJECT SUBMITTED
        </span>
      )}
    </div>
  );
}
