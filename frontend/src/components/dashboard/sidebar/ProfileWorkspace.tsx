import React, { useState, useEffect } from 'react';
import LoginEmailChange from './LoginEmailChange';
import ModalPortal from '../ModalPortal';
import type { AuthUser } from '../types';
import CollegeTypeahead from '../../registration/CollegeTypeahead';
import {
  PARTICIPANT_STATUSES,
  PARTICIPANT_STATUS_LABELS,
  isInstitutionParticipant,
  type ParticipantStatus,
} from '../../../../../shared/participant-affiliation';

interface ProfileWorkspaceProps {
  user: AuthUser | null;
  apiBase?: string;
  token?: string | null;
  coordinatorCapabilities?: { canManageOperations: boolean; canManageContent: boolean } | null;
  onProfileUpdated?: (updatedFields: Partial<AuthUser>) => void;
}

const COUNTRY_OPTIONS = [
  'United States (US)',
  'Germany / EU',
  'United Kingdom (UK)',
  'Canada',
  'Australia',
  'Ireland',
  'Singapore',
  'Other / Open',
];

const INTAKE_OPTIONS = [
  'Fall 2026',
  'Spring 2027',
  'Fall 2027',
  'Spring 2028 or Later',
  'Undecided',
];

const MENTOR_DOMAIN_OPTIONS = [
  'software',
  'ai',
  'hardware',
  'robotics',
  'drones',
  'cloud',
  'iot',
  'cybersecurity',
  'design',
];

interface RoleProfileMeta {
  eyebrow: string;
  title: string;
  subtitle: string;
  badge: string;
  badgeColors: { bg: string; text: string; border: string };
  orgLabel: string;
  orgPlaceholder: string;
  jobRoleLabel: string;
  jobRolePlaceholder: string;
  bioLabel: string;
  bioPlaceholder: string;
}

const ROLE_PROFILE_META: Record<AuthUser['role'], RoleProfileMeta> = {
  super_admin: {
    eyebrow: '// SUPER ADMIN PROFILE',
    title: 'Super Admin Profile',
    subtitle: 'Manage your platform administrator identity, designation, and contact details.',
    badge: 'SUPER ADMIN',
    badgeColors: { bg: '#FEE2E2', text: '#991B1B', border: '#F87171' },
    orgLabel: 'ORGANIZATION / UNIT',
    orgPlaceholder: 'e.g. VAYUTHON Core Committee / Genmitra',
    jobRoleLabel: 'ADMINISTRATIVE TITLE',
    jobRolePlaceholder: 'e.g. Platform Director / Chief Organizer',
    bioLabel: 'ADMIN NOTES / BIO',
    bioPlaceholder: 'Brief note on your administrative responsibilities...',
  },
  admin: {
    eyebrow: '// ADMIN PROFILE',
    title: 'Administrator Profile',
    subtitle: 'Manage your event administrator identity, affiliation, and contact details.',
    badge: 'ADMIN',
    badgeColors: { bg: '#FEE2E2', text: '#DC2626', border: '#FCA5A5' },
    orgLabel: 'ORGANIZATION / INSTITUTION',
    orgPlaceholder: 'e.g. Chalapathi University / Genmitra',
    jobRoleLabel: 'ADMINISTRATIVE ROLE / TITLE',
    jobRolePlaceholder: 'e.g. Operations Lead / Program Manager',
    bioLabel: 'SHORT BIO',
    bioPlaceholder: 'Describe your role in managing VAYUTHON operations...',
  },
  judge: {
    eyebrow: '// JURY PROFILE',
    title: 'Judge Profile',
    subtitle: 'Manage your jury credentials, affiliation, bio, and review assigned expertise domains.',
    badge: 'JUDGE',
    badgeColors: { bg: '#EEF2FF', text: '#4F46E5', border: '#C7D2FE' },
    orgLabel: 'INSTITUTION / COMPANY',
    orgPlaceholder: 'e.g. IIT Madras / ISRO / Microsoft Research',
    jobRoleLabel: 'DESIGNATION / TITLE',
    jobRolePlaceholder: 'e.g. Principal AI Architect / Professor',
    bioLabel: 'JURY BIO & BACKGROUND',
    bioPlaceholder: 'Summarize your technical background and evaluation focus...',
  },
  reviewer: {
    eyebrow: '// REVIEWER PROFILE',
    title: 'Reviewer Profile',
    subtitle: 'Manage your account details for pre-event project review.',
    badge: 'REVIEWER',
    badgeColors: { bg: '#EEF2FF', text: '#4F46E5', border: '#C7D2FE' },
    orgLabel: 'COMPANY / INSTITUTION',
    orgPlaceholder: 'Your organisation',
    jobRoleLabel: 'DESIGNATION / TITLE',
    jobRolePlaceholder: 'Your role',
    bioLabel: 'BIO',
    bioPlaceholder: 'Your research background',
  },
  mentor: {
    eyebrow: '// MENTOR PROFILE',
    title: 'Mentor Profile',
    subtitle: 'Keep your mentorship domains, technical bio, and contact links up to date for squads.',
    badge: 'MENTOR',
    badgeColors: { bg: '#FEF3C7', text: '#D97706', border: '#FDE68A' },
    orgLabel: 'COMPANY / INSTITUTION',
    orgPlaceholder: 'e.g. AWS / Qualcomm / Research Lab',
    jobRoleLabel: 'ROLE / SPECIALTY',
    jobRolePlaceholder: 'e.g. Staff Robotics Engineer / Cloud Architect',
    bioLabel: 'MENTOR BIO',
    bioPlaceholder: 'Share what technical blockers and architecture topics you help squads solve...',
  },
  coordinator: {
    eyebrow: '// COORDINATOR PROFILE',
    title: 'Coordinator Profile',
    subtitle: 'Manage your coordinator details, campus department, and active workstreams.',
    badge: 'COORDINATOR',
    badgeColors: { bg: '#E0F2FE', text: '#0369A1', border: '#7DD3FC' },
    orgLabel: 'INSTITUTION / DEPARTMENT',
    orgPlaceholder: 'e.g. Dept. of CSE, Chalapathi Institute',
    jobRoleLabel: 'COORDINATOR TITLE',
    jobRolePlaceholder: 'e.g. Floor Operations Coordinator / Content Lead',
    bioLabel: 'COORDINATION NOTES',
    bioPlaceholder: 'Note your shift coverage, track ownership, or team coordination scope...',
  },
  onboarder: {
    eyebrow: '// ONBOARDER PROFILE',
    title: 'Onboarder Profile',
    subtitle: 'Manage your registration desk identity, campus affiliation, and station details.',
    badge: 'ONBOARDER',
    badgeColors: { bg: '#DCFCE7', text: '#15803D', border: '#86EFAC' },
    orgLabel: 'CAMPUS / DESK ORGANIZATION',
    orgPlaceholder: 'e.g. Chalapathi University Help Desk',
    jobRoleLabel: 'DESK ASSIGNMENT',
    jobRolePlaceholder: 'e.g. Spot Registration & Cash Verification Lead',
    bioLabel: 'STATION NOTES',
    bioPlaceholder: 'Optional notes about your onboarding counter or shift...',
  },
  helpdesk: {
    eyebrow: '// HELPDESK PROFILE',
    title: 'Helpdesk Profile',
    subtitle: 'Manage your contact and support desk details.',
    badge: 'HELPDESK',
    badgeColors: { bg: '#DCFCE7', text: '#15803D', border: '#86EFAC' },
    orgLabel: 'ORGANIZATION',
    orgPlaceholder: 'e.g. Event support desk',
    jobRoleLabel: 'DESK ASSIGNMENT',
    jobRolePlaceholder: 'e.g. Registration support',
    bioLabel: 'STATION NOTES',
    bioPlaceholder: 'Optional notes about your station or shift',
  },
  volunteer: {
    eyebrow: '// VOLUNTEER PROFILE',
    title: 'Volunteer Profile',
    subtitle: 'Manage your volunteer identity, campus details, and event floor station assignment.',
    badge: 'VOLUNTEER',
    badgeColors: { bg: '#F3E8FF', text: '#9333EA', border: '#D8B4FE' },
    orgLabel: 'COLLEGE / ORGANIZATION',
    orgPlaceholder: 'e.g. Chalapathi Institute of Technology',
    jobRoleLabel: 'STATION / DUTY ROLE',
    jobRolePlaceholder: 'e.g. Check-In Gate / Food & Swag Counter / Hall Runner',
    bioLabel: 'VOLUNTEER NOTES',
    bioPlaceholder: 'Optional notes on your availability or assigned hall...',
  },
  ambassador: {
    eyebrow: '// AMBASSADOR PROFILE',
    title: 'Ambassador Profile',
    subtitle: 'Manage your campus ambassador contact details, community affiliation, and social profiles.',
    badge: 'AMBASSADOR',
    badgeColors: { bg: '#FCE7F3', text: '#BE185D', border: '#F9A8D4' },
    orgLabel: 'CAMPUS / COMMUNITY',
    orgPlaceholder: 'e.g. Campus Chapter / Tech Community Name',
    jobRoleLabel: 'AMBASSADOR TRACK / ROLE',
    jobRolePlaceholder: 'e.g. Student Ambassador / Technical Content Creator',
    bioLabel: 'AMBASSADOR BIO',
    bioPlaceholder: 'Tell squads and organizers about your campus or community reach...',
  },
  captain: {
    eyebrow: '// CAPTAIN PROFILE',
    title: 'My Profile',
    subtitle: 'Manage your personal details, profession, institution, and career preferences.',
    badge: 'CAPTAIN',
    badgeColors: { bg: '#FFF1EB', text: '#FF5500', border: '#FFD9CC' },
    orgLabel: 'COMPANY / ORGANIZATION',
    orgPlaceholder: 'e.g. Google / Microsoft / Startup / Self-Employed',
    jobRoleLabel: 'JOB ROLE / TITLE',
    jobRolePlaceholder: 'e.g. Software Engineer / Product Designer / Architect',
    bioLabel: 'SHORT BIO (OPTIONAL)',
    bioPlaceholder: 'What are you excited to build at VAYUTHON 2026?',
  },
  participant: {
    eyebrow: '// BUILDER PROFILE',
    title: 'My Profile',
    subtitle: 'Manage your personal details, profession, institution, and career preferences.',
    badge: 'BUILDER',
    badgeColors: { bg: '#F1F5F9', text: '#475569', border: '#CBD5E1' },
    orgLabel: 'COMPANY / ORGANIZATION',
    orgPlaceholder: 'e.g. Google / Microsoft / Startup / Self-Employed',
    jobRoleLabel: 'JOB ROLE / TITLE',
    jobRolePlaceholder: 'e.g. Software Engineer / Product Designer / Architect',
    bioLabel: 'SHORT BIO (OPTIONAL)',
    bioPlaceholder: 'What are you excited to build at VAYUTHON 2026?',
  },
};

const labelStyle: React.CSSProperties = {
  display: 'block',
  fontSize: '11px',
  fontWeight: 700,
  fontFamily: "'JetBrains Mono', monospace",
  marginBottom: '4px',
  color: '#334155',
};

const sectionTitleStyle: React.CSSProperties = {
  fontSize: '11.5px',
  fontFamily: "'JetBrains Mono', monospace",
  fontWeight: 800,
  color: '#0B0F19',
  margin: '0 0 10px',
  textTransform: 'uppercase',
  letterSpacing: '0.04em',
};

export default function ProfileWorkspace({
  user,
  apiBase = '',
  token,
  coordinatorCapabilities,
  onProfileUpdated,
}: ProfileWorkspaceProps) {
  const role: AuthUser['role'] = user?.role || 'participant';
  const isBuilder = role === 'captain' || role === 'participant';
  const meta = ROLE_PROFILE_META[role] || ROLE_PROFILE_META.participant;
  const isSystemToken = Boolean(user?.isSystemToken || user?.id === 'system_admin');
  const canChangeLoginEmail = Boolean(user?.canChangeLoginEmail && isBuilder && !isSystemToken && !user.isAdminImpersonation && token);

  const [fullName, setFullName] = useState(user?.fullName || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [bio, setBio] = useState(user?.bio || '');
  const [participantStatus, setParticipantStatus] = useState<ParticipantStatus>(user?.participantStatus || 'student');
  const [college, setCollege] = useState(user?.college || (user?.participantStatus === 'professional' ? '' : user?.organization || ''));
  const [collegeId, setCollegeId] = useState<string | undefined>(user?.collegeId || undefined);
  const [degree, setDegree] = useState(user?.degree || '');
  const [graduationYear, setGraduationYear] = useState<number | string>(
    user?.graduationYear !== undefined && user?.graduationYear !== null ? user.graduationYear : ''
  );
  const [jobRole, setJobRole] = useState(user?.jobRole || '');
  const [organization, setOrganization] = useState(user?.organization || '');

  const [expertiseDomains, setExpertiseDomains] = useState<string[]>(user?.expertiseDomains || []);
  const [customDomainInput, setCustomDomainInput] = useState('');

  const [futurePlan, setFuturePlan] = useState(user?.futurePlan || '');
  const [abroadCountries, setAbroadCountries] = useState<string[]>(user?.abroadTargetCountries || []);
  const [abroadIntake, setAbroadIntake] = useState(user?.abroadTargetIntake || '');
  const [abroadDegree, setAbroadDegree] = useState(user?.abroadTargetDegree || '');
  const [linkedinUrl, setLinkedinUrl] = useState(user?.linkedinUrl || '');
  const [githubUrl, setGithubUrl] = useState(user?.githubUrl || '');
  const [resumeUrl, setResumeUrl] = useState(user?.resumeUrl || '');

  const [saving, setSaving] = useState(false);
  const [isEmailDialogOpen, setIsEmailDialogOpen] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!user) return;
    setFullName(user.fullName || '');
    setPhone(user.phone || '');
    setBio(user.bio || '');
    setParticipantStatus(user.participantStatus || 'student');
    setCollege(user.college || (user.participantStatus === 'professional' ? '' : user.organization || ''));
    setCollegeId(user.collegeId || undefined);
    setDegree(user.degree || '');
    setGraduationYear(
      user.graduationYear !== undefined && user.graduationYear !== null ? user.graduationYear : ''
    );
    setJobRole(user.jobRole || '');
    setOrganization(user.organization || '');
    setExpertiseDomains(Array.isArray(user.expertiseDomains) ? user.expertiseDomains : []);
    setFuturePlan(user.futurePlan || '');
    setAbroadCountries(Array.isArray(user.abroadTargetCountries) ? user.abroadTargetCountries : []);
    setAbroadIntake(user.abroadTargetIntake || '');
    setAbroadDegree(user.abroadTargetDegree || '');
    setLinkedinUrl(user.linkedinUrl || '');
    setGithubUrl(user.githubUrl || '');
    setResumeUrl(user.resumeUrl || '');
  }, [user]);

  const isAcademic = isBuilder && isInstitutionParticipant(participantStatus);

  const handleCountryToggle = (country: string) => {
    setAbroadCountries((prev) =>
      prev.includes(country) ? prev.filter((c) => c !== country) : [...prev, country]
    );
  };

  const handleMentorDomainToggle = (domain: string) => {
    const clean = domain.trim().toLowerCase();
    if (!clean) return;
    setExpertiseDomains((prev) =>
      prev.includes(clean) ? prev.filter((d) => d !== clean) : [...prev, clean]
    );
  };

  const handleAddCustomDomain = () => {
    const clean = customDomainInput.trim().toLowerCase();
    if (!clean) return;
    if (!expertiseDomains.includes(clean)) {
      setExpertiseDomains((prev) => [...prev, clean]);
    }
    setCustomDomainInput('');
  };

  const handleSave = async (e: React.SubmitEvent) => {
    e.preventDefault();
    if (isSystemToken) return;
    setSaving(true);
    setSuccessMsg('');
    setErrorMsg('');

    if (!/^\d{10}$/.test(phone.trim())) {
      setErrorMsg('Enter a valid 10-digit phone number.');
      setSaving(false);
      return;
    }

    if (isBuilder) {
      if (isAcademic) {
        if (participantStatus === 'student' && !college.trim()) {
          setErrorMsg('Please select or specify your college / institution.');
          setSaving(false);
          return;
        }
        if (participantStatus === 'student' && !degree.trim()) {
          setErrorMsg('Please enter your degree program.');
          setSaving(false);
          return;
        }
        if (graduationYear) {
          const year = Number(graduationYear);
          const minYear = participantStatus === 'alumni' ? 1950 : 2024;
          const maxYear = participantStatus === 'alumni' ? 2026 : 2032;
          if (Number.isNaN(year) || year < minYear || year > maxYear) {
            setErrorMsg(`Graduation year must be between ${minYear} and ${maxYear}.`);
            setSaving(false);
            return;
          }
        }
      } else if (participantStatus === 'professional') {
        if (!organization.trim()) {
          setErrorMsg('Please enter your company / organization name.');
          setSaving(false);
          return;
        }
        if (!jobRole.trim()) {
          setErrorMsg('Please enter your job role / title.');
          setSaving(false);
          return;
        }
      }
    }

    try {
      const payload: Record<string, unknown> = isBuilder
        ? {
            fullName: fullName.trim(),
            phone: phone.trim(),
            bio: bio.trim(),
            participantStatus,
            college: isAcademic ? college.trim() : '',
            collegeId: isAcademic ? (collegeId || null) : null,
            degree: isAcademic ? degree.trim() : '',
            graduationYear: isAcademic && graduationYear ? Number(graduationYear) : null,
            organization: isAcademic ? (college.trim() || organization.trim()) : organization.trim(),
            jobRole: isAcademic ? '' : jobRole.trim(),
            futurePlan: futurePlan.trim(),
            abroadTargetCountries: abroadCountries,
            abroadTargetIntake: abroadIntake.trim(),
            abroadTargetDegree: abroadDegree.trim(),
            linkedinUrl: linkedinUrl.trim(),
            githubUrl: githubUrl.trim(),
            resumeUrl: resumeUrl.trim(),
          }
        : {
            fullName: fullName.trim(),
            phone: phone.trim(),
            bio: bio.trim(),
            organization: organization.trim(),
            jobRole: jobRole.trim(),
            ...(['judge', 'mentor', 'admin', 'super_admin', 'coordinator', 'ambassador'].includes(role)
              ? { linkedinUrl: linkedinUrl.trim() }
              : {}),
            ...(['judge', 'mentor', 'ambassador'].includes(role)
              ? { githubUrl: githubUrl.trim() }
              : {}),
            ...(role === 'mentor' ? { expertiseDomains } : {}),
          };

      const res = await fetch(`${apiBase}/api/auth/profile`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to update profile.');
      }

      setSuccessMsg('Profile saved successfully!');
      onProfileUpdated?.(payload as Partial<AuthUser>);
    } catch (err: any) {
      setErrorMsg(err.message || 'Unable to save profile.');
    } finally {
      setSaving(false);
    }
  };

  const renderRoleBanner = () => (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '10px',
        padding: '12px 14px',
        borderRadius: '10px',
        background: '#F8FAFC',
        border: '1px solid #E2E8F0',
        marginBottom: '16px',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
        <span
          style={{
            fontSize: '10px',
            fontWeight: 800,
            fontFamily: "'JetBrains Mono', monospace",
            padding: '3px 8px',
            borderRadius: '5px',
            background: meta.badgeColors.bg,
            color: meta.badgeColors.text,
            border: `1px solid ${meta.badgeColors.border}`,
          }}
        >
          {meta.badge}
        </span>
        {user?.publicId && (
          <span
            style={{
              fontSize: '11px',
              fontWeight: 700,
              fontFamily: "'JetBrains Mono', monospace",
              padding: '3px 8px',
              borderRadius: '5px',
              background: '#FFFFFF',
              color: '#0B0F19',
              border: '1px solid #CBD5E1',
            }}
          >
            ID: {user.publicId}
          </span>
        )}
        {(role === 'super_admin' || role === 'admin') && (
          <span style={{ fontSize: '12px', color: '#475569', fontWeight: 600 }}>
            {role === 'super_admin'
              ? 'Access: Full Platform & User Permissions'
              : 'Access: Event Operations, Jury, Content & Squads (No Users Management)'}
          </span>
        )}
        {role === 'onboarder' && (
          <span style={{ fontSize: '12px', color: user?.spotRegistrationAuthorized ? '#15803D' : '#64748B', fontWeight: 600 }}>
            Spot Cash Desk: {user?.spotRegistrationAuthorized ? 'Authorized' : 'Standard Desk Access'}
          </span>
        )}
        {role === 'coordinator' && coordinatorCapabilities && (
          <span style={{ fontSize: '12px', color: '#0369A1', fontWeight: 600 }}>
            Workstreams:{' '}
            {[
              coordinatorCapabilities.canManageOperations ? 'Operations' : null,
              coordinatorCapabilities.canManageContent ? 'Content & Schedule' : null,
            ]
              .filter(Boolean)
              .join(' + ') || 'Standard Coordinator'}
          </span>
        )}
        {role === 'ambassador' && user?.ambassadorProfile?.referralCode && (
          <span style={{ fontSize: '12px', color: '#BE185D', fontWeight: 700, fontFamily: "'JetBrains Mono', monospace" }}>
            Ref Code: {user.ambassadorProfile.referralCode}
          </span>
        )}
      </div>

      {role === 'ambassador' && (
        <a
          href="/ambassadors/me"
          style={{
            fontSize: '12px',
            fontWeight: 700,
            color: '#9A3412',
            textDecoration: 'none',
          }}
        >
          ← Referral Dashboard
        </a>
      )}
    </div>
  );

  const showLinksSection = isBuilder || ['judge', 'mentor', 'admin', 'super_admin', 'coordinator', 'ambassador'].includes(role);
  const showGithub = isBuilder || ['judge', 'mentor', 'ambassador'].includes(role);
  const requiredProfileItems = [
    { label: 'Full name', complete: fullName.trim().length >= 2 },
    { label: 'Phone number', complete: /^\d{10}$/.test(phone.trim()) },
    ...(isBuilder ? [
      { label: 'Participant status', complete: Boolean(participantStatus) },
      ...(isAcademic ? [
        { label: 'Institution', complete: Boolean(college.trim()) },
        ...(participantStatus === 'student' ? [{ label: 'Degree', complete: Boolean(degree.trim()) }] : []),
        { label: 'Graduation year', complete: Boolean(graduationYear) },
      ] : [
        { label: 'Company / organization', complete: Boolean(organization.trim()) },
        { label: 'Job role', complete: Boolean(jobRole.trim()) },
      ]),
    ] : [
      { label: 'Organization', complete: Boolean(organization.trim()) },
      { label: 'Job title', complete: Boolean(jobRole.trim()) },
    ]),
    ...(role === 'mentor' ? [{ label: 'Mentorship expertise', complete: expertiseDomains.length > 0 }] : []),
  ];
  const profileCompletionPercent = Math.round(requiredProfileItems.filter(item => item.complete).length / requiredProfileItems.length * 100);

  return (
    <section className="dashboard-panel dashboard-workspace-panel">
      <div className="profile-heading">
        <div className="profile-heading-copy">
          <p className="dashboard-eyebrow" style={{ margin: 0 }}>{meta.eyebrow}</p>
          <h2 className="dashboard-panel-title" style={{ margin: '2px 0 4px' }}>{meta.title}</h2>
          <p className="dashboard-panel-copy" style={{ margin: 0 }}>{meta.subtitle}</p>
        </div>
        <div className="profile-completion-indicator" aria-label={`Profile ${profileCompletionPercent}% complete`}>
          <div
            className="profile-completion-ring"
            role="progressbar"
            aria-label="Profile completeness"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={profileCompletionPercent}
            style={{ '--profile-completion-offset': `${150.8 - profileCompletionPercent * 1.508}px` } as React.CSSProperties}
          >
            <svg viewBox="0 0 56 56" aria-hidden="true">
              <circle className="profile-completion-ring-track" cx="28" cy="28" r="24" />
              <circle className="profile-completion-ring-value" cx="28" cy="28" r="24" />
            </svg>
            <span>{profileCompletionPercent}%</span>
          </div>
          <span className="profile-completion-ring-label">Complete</span>
        </div>
        <div className="profile-completion-mobile" role="progressbar" aria-label="Profile completeness" aria-valuemin={0} aria-valuemax={100} aria-valuenow={profileCompletionPercent}>
          <div className="profile-completion-mobile-copy"><strong>Profile completeness</strong><span>{profileCompletionPercent}%</span></div>
          <div className="profile-completion-meter-track"><span style={{ width: `${profileCompletionPercent}%` }} /></div>
          {profileCompletionPercent < 100 && <p>Complete the required details below to unlock your dashboard.</p>}
        </div>
      </div>

      {user && renderRoleBanner()}

      {user && token && canChangeLoginEmail && (
        <ModalPortal isOpen={isEmailDialogOpen} onClose={() => setIsEmailDialogOpen(false)} maxWidth="460px" labelledBy="change-login-email-title">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '16px 20px', borderBottom: '1px solid #E2E8F0', flexShrink: 0 }}>
            <h3 id="change-login-email-title" style={{ margin: 0, fontSize: '17px', fontWeight: 800 }}>Change login email</h3>
            <button type="button" onClick={() => setIsEmailDialogOpen(false)} style={{ background: 'none', border: 'none', fontSize: '18px', cursor: 'pointer', color: '#64748B', padding: '4px 8px' }} aria-label="Close dialog">✕</button>
          </div>
          <LoginEmailChange key={user.id} apiBase={apiBase} token={token} onComplete={message => { setSuccessMsg(message); setIsEmailDialogOpen(false); }} />
        </ModalPortal>
      )}

      {isSystemToken && (
        <div
          style={{
            background: '#FFF7ED',
            border: '1px solid #FDBA74',
            color: '#9A3412',
            padding: '10px 14px',
            borderRadius: '8px',
            fontSize: '12.5px',
            marginBottom: '14px',
          }}
        >
          You are signed in with an environment-level System Administrator token (`system_admin`). Token sessions do not store a mutable user profile row.
        </div>
      )}

      {errorMsg && (
        <div style={{
          background: '#FEF2F2',
          border: '1px solid #FCA5A5',
          color: '#991B1B',
          padding: '8px 12px',
          borderRadius: '6px',
          fontSize: '12px',
          marginBottom: '12px',
        }}>
          {errorMsg}
        </div>
      )}

      {successMsg && (
        <div style={{
          background: '#F0FDF4',
          border: '1px solid #86EFAC',
          color: '#166534',
          padding: '8px 12px',
          borderRadius: '6px',
          fontSize: '12px',
          marginBottom: '12px',
        }}>
          ✓ {successMsg}
        </div>
      )}

      <form
        onSubmit={handleSave}
        onInvalid={(event) => {
          const target = event.target;
          if (target instanceof HTMLElement) {
            const section = target.closest('details.profile-section') as HTMLDetailsElement | null;
            if (section) section.open = true;
          }
        }}
        className="dash-no-wrap profile-editor-form"
        style={{
          display: 'flex',
          flexDirection: 'column',
          flexWrap: 'nowrap',
          gap: '10px',
        }}
      >
        {/* Section 1: Identity & Contact */}
        <details className="profile-section" open>
          <summary><h3 style={sectionTitleStyle}>1. Account Identity & Contact</h3></summary>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '12px 16px' }}>
            <div>
              <label style={labelStyle}>FULL NAME *</label>
              <input
                maxLength={100}
                minLength={2}
                type="text"
                required
                disabled={isSystemToken}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Your full name"
                className="dashboard-control"
              />
            </div>

            <div>
              <label style={labelStyle}>EMAIL ADDRESS</label>
              <div className="profile-email-control">
                <div className="profile-email-value" aria-label="Email address">{user?.email || ''}</div>
                {canChangeLoginEmail && (
                  <button type="button" onClick={() => setIsEmailDialogOpen(true)} aria-label="Change login email" title="Change login email" className="profile-email-edit">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L8 18l-4 1 1-4Z"/></svg>
                  </button>
                )}
              </div>
            </div>

            <div>
              <label style={labelStyle}>PHONE NUMBER</label>
              <input
                maxLength={10}
                minLength={10}
                type="tel"
                inputMode="numeric"
                autoComplete="tel-national"
                required
                pattern="[0-9]{10}"
                title="Enter exactly 10 digits."
                disabled={isSystemToken}
                value={phone}
                onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                placeholder="10-digit phone number"
                className="dashboard-control"
              />
            </div>
          </div>

          <div style={{ marginTop: '12px' }}>
            <label style={labelStyle}>{meta.bioLabel}</label>
            <textarea
              rows={2}
              maxLength={1000}
              disabled={isSystemToken}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder={meta.bioPlaceholder}
              className="dashboard-control"
              style={{
                resize: 'vertical',
                fontFamily: 'inherit',
                ...(isSystemToken ? { background: '#F8FAFC', color: '#64748B' } : {}),
              }}
            />
          </div>
        </details>

        {/* Section 2: Role-tailored Affiliation & Credentials */}
        {isBuilder ? (
          <details className="profile-section">
            <summary><h3 style={sectionTitleStyle}>2. Profession &amp; Affiliation</h3></summary>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div style={{ maxWidth: '420px' }}>
                <label style={labelStyle}>PARTICIPANT STATUS / PROFESSION *</label>
                <select
                  value={participantStatus}
                  onChange={(e) => setParticipantStatus(e.target.value as ParticipantStatus)}
                  className="dashboard-control"
                >
                  {PARTICIPANT_STATUSES.map((key) => (
                    <option key={key} value={key}>
                      {PARTICIPANT_STATUS_LABELS[key]}
                    </option>
                  ))}
                </select>
              </div>

              {isAcademic ? (
                <div style={{
                  background: '#F8FAFC',
                  border: '1px solid #E2E8F0',
                  borderRadius: '8px',
                  padding: '14px 16px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '12px',
                }}>
                  <div>
                    <label style={{ ...labelStyle, fontSize: '10.5px', marginBottom: '6px' }}>
                      {participantStatus === 'alumni' ? 'FORMER INSTITUTION / COLLEGE *' : 'CURRENT INSTITUTION / COLLEGE *'}
                    </label>
                    <CollegeTypeahead
                      value={college}
                      collegeId={collegeId}
                      onChange={(cName, cId) => {
                        setCollege(cName);
                        setCollegeId(cId);
                      }}
                      required
                      placeholder="Search or select college (e.g. Chalapathi, IIT, NIT, BITS)..."
                      apiBase={apiBase}
                    />
                    <span style={{ fontSize: '11px', color: '#64748B', marginTop: '4px', display: 'block' }}>
                      Search across 14,000+ accredited Indian universities and colleges, or add an unlisted campus.
                    </span>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '12px 16px' }}>
                    <div>
                      <label style={{ ...labelStyle, fontSize: '10.5px' }}>
                        DEGREE PROGRAM {participantStatus === 'student' ? '*' : '(OPTIONAL)'}
                      </label>
                      <input
                        maxLength={100}
                        type="text"
                        required={participantStatus === 'student'}
                        value={degree}
                        onChange={(e) => setDegree(e.target.value)}
                        placeholder="e.g. B.Tech Computer Science / BCA / MCA"
                        className="dashboard-control"
                      />
                    </div>

                    <div>
                      <label style={{ ...labelStyle, fontSize: '10.5px' }}>
                        {participantStatus === 'student' ? 'EXPECTED GRADUATION YEAR *' : 'GRADUATION YEAR *'}
                      </label>
                      <input
                        type="number"
                        required
                        min={participantStatus === 'alumni' ? 1950 : 2024}
                        max={participantStatus === 'alumni' ? 2026 : 2032}
                        value={graduationYear}
                        onChange={(e) => setGraduationYear(e.target.value ? Number(e.target.value) : '')}
                        placeholder={participantStatus === 'alumni' ? 'e.g. 2022' : 'e.g. 2026'}
                        className="dashboard-control"
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <div style={{
                  background: '#F8FAFC',
                  border: '1px solid #E2E8F0',
                  borderRadius: '8px',
                  padding: '14px 16px',
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
                  gap: '12px 16px',
                }}>
                  <div>
                    <label style={{ ...labelStyle, fontSize: '10.5px' }}>
                      COMPANY / ORGANIZATION {['professional', 'independent'].includes(participantStatus) ? '*' : '(OPTIONAL)'}
                    </label>
                    <input
                      maxLength={200}
                      type="text"
                      required={['professional', 'independent'].includes(participantStatus)}
                      value={organization}
                      onChange={(e) => setOrganization(e.target.value)}
                      placeholder={meta.orgPlaceholder}
                      className="dashboard-control"
                    />
                  </div>

                  <div>
                    <label style={{ ...labelStyle, fontSize: '10.5px' }}>
                      JOB ROLE / TITLE {['professional', 'independent'].includes(participantStatus) ? '*' : '(OPTIONAL)'}
                    </label>
                    <input
                      maxLength={100}
                      type="text"
                      required={['professional', 'independent'].includes(participantStatus)}
                      value={jobRole}
                      onChange={(e) => setJobRole(e.target.value)}
                      placeholder={meta.jobRolePlaceholder}
                      className="dashboard-control"
                    />
                  </div>
                </div>
              )}
            </div>
          </details>
        ) : (
          <details className="profile-section">
            <summary><h3 style={sectionTitleStyle}>2. Role &amp; Organizational Details</h3></summary>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '12px 16px' }}>
              <div>
                <label style={labelStyle}>{meta.orgLabel} *</label>
                <input
                  maxLength={200}
                  type="text"
                  required
                  disabled={isSystemToken}
                  value={organization}
                  onChange={(e) => setOrganization(e.target.value)}
                  placeholder={meta.orgPlaceholder}
                  className="dashboard-control"
                />
              </div>

              <div>
                <label style={labelStyle}>{meta.jobRoleLabel} *</label>
                <input
                  maxLength={100}
                  type="text"
                  required
                  disabled={isSystemToken}
                  value={jobRole}
                  onChange={(e) => setJobRole(e.target.value)}
                  placeholder={meta.jobRolePlaceholder}
                  className="dashboard-control"
                />
              </div>
            </div>
          </details>
        )}

        {/* Section 3 (Judge): Verified Judging Domains */}
        {role === 'judge' && (
          <details className="profile-section">
            <summary><h3 style={sectionTitleStyle}>3. Assigned Judging Domains</h3></summary>
            <div style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '8px', padding: '12px 14px' }}>
              {expertiseDomains.length > 0 ? (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '8px' }}>
                  {expertiseDomains.map((d) => (
                    <span
                      key={d}
                      style={{
                        fontSize: '11px',
                        fontWeight: 700,
                        fontFamily: "'JetBrains Mono', monospace",
                        textTransform: 'uppercase',
                        padding: '4px 10px',
                        borderRadius: '999px',
                        background: '#EEF2FF',
                        color: '#4338CA',
                        border: '1px solid #C7D2FE',
                      }}
                    >
                      {d}
                    </span>
                  ))}
                </div>
              ) : (
                <p style={{ margin: '0 0 6px', fontSize: '12.5px', color: '#475569' }}>
                  No domain specializations assigned yet.
                </p>
              )}
              <p style={{ margin: 0, fontSize: '11.5px', color: '#64748B' }}>
                Judging expertise domains are certified and managed by event administrators to ensure domain-matched finalist evaluations.
              </p>
            </div>
          </details>
        )}

        {/* Section 3 (Mentor): Mentorship Focus Domains */}
        {role === 'mentor' && (
          <details className="profile-section">
            <summary><h3 style={sectionTitleStyle}>3. Mentorship Focus Domains</h3></summary>
            <div style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '8px', padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {Array.from(new Set([...MENTOR_DOMAIN_OPTIONS, ...expertiseDomains])).map((domain) => {
                  const active = expertiseDomains.includes(domain);
                  return (
                    <button
                      key={domain}
                      type="button"
                      onClick={() => handleMentorDomainToggle(domain)}
                      style={{
                        padding: '5px 10px',
                        borderRadius: '999px',
                        fontSize: '11px',
                        fontWeight: 700,
                        fontFamily: "'JetBrains Mono', monospace",
                        textTransform: 'uppercase',
                        cursor: 'pointer',
                        border: `1px solid ${active ? '#D97706' : '#CBD5E1'}`,
                        background: active ? '#FEF3C7' : '#FFFFFF',
                        color: active ? '#92400E' : '#475569',
                      }}
                    >
                      {active ? `✓ ${domain}` : `+ ${domain}`}
                    </button>
                  );
                })}
              </div>
              <div style={{ display: 'flex', gap: '8px', maxWidth: '380px' }}>
                <input
                  type="text"
                  maxLength={40}
                  value={customDomainInput}
                  onChange={(e) => setCustomDomainInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddCustomDomain();
                    }
                  }}
                  placeholder="Add custom domain (e.g. embedded)"
                  className="dashboard-control"
                />
                <button
                  type="button"
                  onClick={handleAddCustomDomain}
                  style={{
                    padding: '8px 14px',
                    borderRadius: '6px',
                    border: '1px solid #CBD5E1',
                    background: '#FFFFFF',
                    fontSize: '12px',
                    fontWeight: 700,
                    cursor: 'pointer',
                    flexShrink: 0,
                  }}
                >
                  Add
                </button>
              </div>
            </div>
          </details>
        )}

        {/* Section 3 (Builders only): Future Plans & Aspirations */}
        {isBuilder && (
          <details className="profile-section">
            <summary><h3 style={sectionTitleStyle}>3. Future Plans &amp; Aspirations</h3></summary>
            <div className="profile-collapsible-body">

            <div>
              <label style={labelStyle}>WHAT ARE YOUR IMMEDIATE FUTURE PLANS?</label>
              <select
                value={futurePlan}
                onChange={(e) => setFuturePlan(e.target.value)}
                className="dashboard-control" style={{ maxWidth: '560px' }}
              >
                <option value="">Select your future plan...</option>
                <option value="study_abroad">Planning Abroad Study (MS / MBA / PhD)</option>
                <option value="full_time_job">Seeking Full-Time Tech Job / Campus Placement</option>
                <option value="internship">Seeking Summer / Winter Internship</option>
                <option value="higher_studies_india">Higher Studies in India (GATE / CAT / M.Tech / MBA)</option>
                <option value="startup">Building a Startup / Founder</option>
                <option value="exploring">Exploring Options / Undecided</option>
              </select>
            </div>

            {futurePlan === 'study_abroad' && (
              <div style={{
                background: '#F8FAFC',
                border: '1px solid #E2E8F0',
                borderRadius: '8px',
                padding: '12px 14px',
                marginTop: '12px',
                display: 'flex',
                flexDirection: 'column',
                flexWrap: 'nowrap',
                gap: '12px',
              }}>
                <div>
                  <label style={{ ...labelStyle, fontSize: '10.5px', marginBottom: '6px' }}>
                    TARGET COUNTRIES (SELECT ALL THAT APPLY)
                  </label>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                    {COUNTRY_OPTIONS.map((c) => {
                      const selected = abroadCountries.includes(c);
                      return (
                        <label
                          key={c}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '6px',
                            fontSize: '11.5px',
                            color: selected ? '#1D4ED8' : '#334155',
                            cursor: 'pointer',
                            padding: '4px 8px',
                            borderRadius: '5px',
                            background: selected ? '#EFF6FF' : '#FFFFFF',
                            border: `1px solid ${selected ? '#93C5FD' : '#CBD5E1'}`,
                            userSelect: 'none',
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={selected}
                            onChange={() => handleCountryToggle(c)}
                            style={{ margin: 0, width: '13px', height: '13px' }}
                          />
                          <span>{c}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '10px 14px' }}>
                  <div>
                    <label style={{ ...labelStyle, fontSize: '10.5px' }}>TARGET INTAKE</label>
                    <select
                      value={abroadIntake}
                      onChange={(e) => setAbroadIntake(e.target.value)}
                      className="dashboard-control"
                    >
                      <option value="">Select intake year...</option>
                      {INTAKE_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>{opt}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label style={{ ...labelStyle, fontSize: '10.5px' }}>TARGET DEGREE / FIELD</label>
                    <input
                      type="text"
                      value={abroadDegree}
                      onChange={(e) => setAbroadDegree(e.target.value)}
                      placeholder="e.g. MS in Computer Science / AI / Robotics"
                      className="dashboard-control"
                    />
                  </div>
                </div>
              </div>
            )}
            </div>
          </details>
        )}

        {/* Section 4 (Role-filtered): Links & Resume */}
        {showLinksSection && (
          <details className="profile-section">
            <summary><h3 style={sectionTitleStyle}>{isBuilder ? '4. Links & Resume' : 'Professional Links'}</h3></summary>
            <div className="profile-collapsible-body">

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '12px 16px' }}>
              <div>
                <label style={labelStyle}>LINKEDIN PROFILE URL</label>
                <input
                  maxLength={300}
                  type="url"
                  disabled={isSystemToken}
                  value={linkedinUrl}
                  onChange={(e) => setLinkedinUrl(e.target.value)}
                  placeholder="https://linkedin.com/in/yourprofile"
                  className="dashboard-control"
                />
              </div>

              {showGithub && (
                <div>
                  <label style={labelStyle}>
                    {role === 'ambassador' ? 'PORTFOLIO / WEBSITE / GITHUB URL' : 'GITHUB PROFILE URL'}
                  </label>
                  <input
                    maxLength={300}
                    type="url"
                    value={githubUrl}
                    onChange={(e) => setGithubUrl(e.target.value)}
                    placeholder="https://github.com/yourhandle"
                    className="dashboard-control"
                  />
                </div>
              )}

              {isBuilder && (
                <div style={{ gridColumn: '1 / -1' }}>
                  <label style={labelStyle}>RESUME LINK (GOOGLE DRIVE / NOTION / PUBLIC LINK)</label>
                  <input
                    maxLength={500}
                    type="url"
                    value={resumeUrl}
                    onChange={(e) => setResumeUrl(e.target.value)}
                    placeholder="https://drive.google.com/file/d/..."
                    className="dashboard-control"
                  />
                </div>
              )}
            </div>
            </div>
          </details>
        )}

        {/* Submit Action */}
        {!isSystemToken && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', paddingTop: '2px' }}>
            <button
              type="submit"
              disabled={saving}
              style={{
                background: '#FF5500',
                color: '#FFFFFF',
                border: 'none',
                padding: '9px 24px',
                borderRadius: '6px',
                fontWeight: 800,
                fontSize: '13px',
                fontFamily: "'JetBrains Mono', monospace",
                cursor: saving ? 'not-allowed' : 'pointer',
                opacity: saving ? 0.7 : 1,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                boxShadow: '0 1px 2px rgba(255, 85, 0, 0.2)',
              }}
            >
              {saving ? 'Saving...' : 'Save Profile'}
            </button>

            {successMsg && (
              <span style={{ fontSize: '12px', color: '#166534', fontWeight: 600 }}>
                ✓ Saved
              </span>
            )}
          </div>
        )}
      </form>

      {isBuilder && (
        <p className="profile-privacy-link">
          Privacy choices are managed separately. <a href="#privacy">Manage privacy choices →</a>
        </p>
      )}
    </section>
  );
}
