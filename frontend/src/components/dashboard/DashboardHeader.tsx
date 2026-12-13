import { useState, useEffect } from 'react';
import type { TeamData, DashboardSection, DashboardTab } from './types';

interface DashboardHeaderProps {
  activeSection?: DashboardSection;
  activeTab?: DashboardTab;
  team: TeamData | null;
  apiBase?: string;
}

interface Announcement {
  id: string;
  title: string;
  message: string;
  priority: 'low' | 'normal' | 'high' | 'urgent';
  is_pinned?: boolean;
  published_at?: string;
  created_at?: string;
}

export default function DashboardHeader({ activeSection, activeTab, team, apiBase = '' }: DashboardHeaderProps) {
  const currentSection = activeSection || activeTab || 'squad';
  const [showNotifications, setShowNotifications] = useState(false);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    fetchAnnouncements();
    const interval = setInterval(fetchAnnouncements, 45000); // 45s polling
    return () => clearInterval(interval);
  }, [apiBase]);

  const fetchAnnouncements = async () => {
    try {
      const res = await fetch(`${apiBase}/api/content/announcements`);
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.announcements)) {
          const list: Announcement[] = data.announcements;
          setAnnouncements(list);

          const lastRead = typeof window !== 'undefined' ? localStorage.getItem('vayuthon_last_read_announcement') : null;
          if (!lastRead) {
            setUnreadCount(list.length);
          } else {
            const unread = list.filter((a) => {
              const time = a.published_at || a.created_at || '';
              return time > lastRead;
            });
            setUnreadCount(unread.length);
          }
        }
      }
    } catch (e) {}
  };

  const markAllAsRead = () => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('vayuthon_last_read_announcement', new Date().toISOString());
    }
    setUnreadCount(0);
  };

  return (
    <div className="dash-header-card" style={{ position: 'relative' }}>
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
          {currentSection === 'reviewer' && 'Research notes'}
          {currentSection === 'mentor' && 'Mentor Hub'}
          {currentSection === 'mentorTeams' && 'Assigned Teams'}
          {currentSection === 'volunteer' && 'Volunteer Welcome Desk'}
          {currentSection === 'volunteerScan' && 'Scan QR Passes'}
          {currentSection === 'eventBadges' && 'Event Badges'}
          {currentSection === 'volunteerVisitors' && 'Visitor Pass Check'}
          {currentSection === 'volunteerRoster' && 'Attendance List'}
          {currentSection === 'onboarder' && 'Team Onboarding'}
          {currentSection === 'helpdeskRegistration' && 'Register Squad'}
          {currentSection === 'helpdeskLeads' && 'Manage Leads'}
          {currentSection === 'onboarderOverview' && 'Onboarding Overview'}
          {currentSection === 'onboarderPayments' && 'Team Payment Collection'}
          {currentSection === 'onboarderVisitors' && 'Visitor Registration'}
          {currentSection === 'onboarderVisitorList' && 'Visitor Directory'}
          {currentSection === 'onboarderCollections' && 'Visitor Payment Collections'}
          {currentSection === 'helpdesk' && 'Squad Accounts & Payments'}
          {currentSection === 'helpdeskLeads' && 'Manage Leads'}
          {currentSection === 'coordinator' && 'Event Coordination'}
          {currentSection === 'coordinatorTasks' && 'Task List'}
          {currentSection === 'coordinatorIncidents' && 'Reported Issues'}
          {currentSection === 'coordinatorContent' && 'Schedule & Announcements'}
          {currentSection === 'profile' && 'My Profile'}
          {currentSection === 'admin' && 'Admin & Settings'}
        </h1>
        <p className="dash-subtitle">
          {currentSection === 'squad' && (team
            ? `${team.problemStatementTitle} • ${team.solutionMedium?.toUpperCase()} Track`
            : 'View your team profile, members, and project status.'
          )}
          {currentSection === 'profile' && 'Manage your personal details, future plans, and career preferences.'}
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
          {currentSection === 'reviewer' && 'Research squad problem statements and save private notes for judging.'}
          {currentSection === 'mentor' && 'See teams looking for technical guidance and help them solve roadblocks.'}
          {currentSection === 'mentorTeams' && 'Review project ideas and progress for the teams assigned to you.'}
          {currentSection === 'volunteer' && 'Welcome participants, verify check-ins, and hand out event kits.'}
          {currentSection === 'volunteerScan' && 'Scan participant QR passes as they arrive at the venue.'}
          {currentSection === 'eventBadges' && 'Scan and assign event badges at the arrival desk.'}
          {currentSection === 'volunteerVisitors' && 'Check visitor passes and help guests enter the event.'}
          {currentSection === 'volunteerRoster' && 'See who has arrived and who has not checked in yet.'}
          {currentSection === 'onboarder' && 'Help team leaders create accounts and set up their teams on-site.'}
          {currentSection === 'helpdeskRegistration' && 'Register an on-site squad and record its payment.'}
          {currentSection === 'helpdeskLeads' && 'Track participant and captain accounts, outreach, and follow-up notes.'}
          {currentSection === 'onboarderOverview' && 'Overview of walk-in registrations and desk activity.'}
          {currentSection === 'onboarderPayments' && 'Collect and record registration fees for teams paying on-site.'}
          {currentSection === 'onboarderVisitors' && 'Register guests and issue visitor passes.'}
          {currentSection === 'onboarderVisitorList' && 'List of all registered visitors and guests.'}
          {currentSection === 'onboarderCollections' && 'Summary of cash and UPI payments collected from visitors.'}
          {currentSection === 'helpdesk' && 'Find a squad, review registration and payment details, and send its lead a secure payment link.'}
          {currentSection === 'helpdeskLeads' && 'Track participant and captain accounts, outreach, and follow-up notes.'}
          {currentSection === 'coordinator' && 'Monitor operations, manage staffing, and keep the event running smoothly.'}
          {currentSection === 'coordinatorTasks' && 'Check off daily event tasks and coordinate with the team.'}
          {currentSection === 'coordinatorIncidents' && 'Address on-ground questions, equipment needs, and urgent issues.'}
          {currentSection === 'coordinatorContent' && 'Post live announcements and keep the event schedule up to date.'}
          {currentSection === 'admin' && 'Manage registered accounts, permissions, and event-wide settings.'}
        </p>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
        {/* Notification Bell with Badge */}
        <div style={{ position: 'relative' }}>
          <button
            type="button"
            onClick={() => {
              setShowNotifications(!showNotifications);
              if (!showNotifications) markAllAsRead();
            }}
            aria-label="Event Announcements & Notifications"
            style={{
              background: '#FFFFFF',
              border: '1.5px solid #0B0F19',
              borderRadius: '10px',
              width: '38px',
              height: '38px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              boxShadow: '2px 2px 0 #0B0F19',
              position: 'relative',
              fontSize: '16px',
            }}
          >
            <span>🔔</span>
            {unreadCount > 0 && (
              <span style={{
                position: 'absolute',
                top: '-4px',
                right: '-4px',
                background: '#EF4444',
                color: '#FFF',
                fontSize: '10px',
                fontWeight: 800,
                borderRadius: '50%',
                width: '18px',
                height: '18px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontFamily: "'JetBrains Mono', monospace",
                border: '1.5px solid #FFF',
              }}>
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </button>

          {/* Notifications Dropdown Drawer */}
          {showNotifications && (
            <div style={{
              position: 'absolute',
              top: '46px',
              right: 0,
              width: '360px',
              maxHeight: '440px',
              background: '#FFFFFF',
              border: '2px solid #0B0F19',
              borderRadius: '14px',
              boxShadow: '6px 6px 0 #0B0F19',
              zIndex: 9999,
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
            }}>
              <div style={{ padding: '14px 18px', background: '#0B0F19', color: '#FFF', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontFamily: "'Space Grotesk', sans-serif", fontWeight: 800, fontSize: '13px', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  Live Announcements ({announcements.length})
                </span>
                <button
                  type="button"
                  onClick={() => setShowNotifications(false)}
                  style={{ background: 'none', border: 'none', color: '#94A3B8', fontSize: '14px', cursor: 'pointer', padding: 0 }}
                >
                  ✕
                </button>
              </div>

              <div style={{ overflowY: 'auto', padding: '12px', display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '360px' }}>
                {announcements.length === 0 ? (
                  <div style={{ padding: '24px 12px', textAlign: 'center', color: '#64748B', fontSize: '13px' }}>
                    No announcements yet. Broadcasts from organizers will appear here.
                  </div>
                ) : (
                  announcements.map((a) => {
                    const isUrgent = a.priority === 'urgent' || a.priority === 'high' || a.is_pinned;
                    return (
                      <div
                        key={a.id}
                        style={{
                          padding: '12px 14px',
                          borderRadius: '8px',
                          border: isUrgent ? '1.5px solid #FCA5A5' : '1px solid #E2E8F0',
                          background: isUrgent ? '#FFF5F5' : '#F8FAFC',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px', marginBottom: '4px' }}>
                          <strong style={{ fontSize: '13px', color: '#0F172A', lineHeight: 1.3 }}>
                            {a.title}
                          </strong>
                          {isUrgent && (
                            <span style={{ fontSize: '9px', fontWeight: 800, color: '#B91C1C', background: '#FEE2E2', padding: '2px 6px', borderRadius: '4px', textTransform: 'uppercase', fontFamily: "'JetBrains Mono', monospace" }}>
                              URGENT
                            </span>
                          )}
                        </div>
                        <p style={{ margin: 0, fontSize: '12px', color: '#475569', lineHeight: 1.45 }}>
                          {a.message}
                        </p>
                        <div style={{ fontSize: '10px', color: '#94A3B8', marginTop: '6px', fontFamily: "'JetBrains Mono', monospace" }}>
                          {a.published_at ? new Date(a.published_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Broadcast'}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}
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
    </div>
  );
}
