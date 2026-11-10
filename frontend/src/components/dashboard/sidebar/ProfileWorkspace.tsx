import React, { useState, useEffect } from 'react';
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

export default function ProfileWorkspace({
  user,
  apiBase = '',
  token,
  onProfileUpdated,
}: ProfileWorkspaceProps) {
  const [fullName, setFullName] = useState(user?.fullName || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [participantStatus, setParticipantStatus] = useState<ParticipantStatus>(user?.participantStatus || 'student');
  const [college, setCollege] = useState(user?.college || (user?.participantStatus === 'professional' ? '' : user?.organization || ''));
  const [collegeId, setCollegeId] = useState<string | undefined>(user?.collegeId || undefined);
  const [degree, setDegree] = useState(user?.degree || '');
  const [graduationYear, setGraduationYear] = useState<number | string>(
    user?.graduationYear !== undefined && user?.graduationYear !== null ? user.graduationYear : ''
  );
  const [jobRole, setJobRole] = useState(user?.jobRole || '');
  const [organization, setOrganization] = useState(user?.organization || '');

  const [futurePlan, setFuturePlan] = useState(user?.futurePlan || '');
  const [abroadCountries, setAbroadCountries] = useState<string[]>(user?.abroadTargetCountries || []);
  const [abroadIntake, setAbroadIntake] = useState(user?.abroadTargetIntake || '');
  const [abroadDegree, setAbroadDegree] = useState(user?.abroadTargetDegree || '');
  const [linkedinUrl, setLinkedinUrl] = useState(user?.linkedinUrl || '');
  const [githubUrl, setGithubUrl] = useState(user?.githubUrl || '');
  const [resumeUrl, setResumeUrl] = useState(user?.resumeUrl || '');
  const [shareWithSponsors, setShareWithSponsors] = useState(user?.shareWithSponsors || false);

  const [saving, setSaving] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Synchronize state when user prop updates
  useEffect(() => {
    if (user) {
      setFullName(user.fullName || '');
      setPhone(user.phone || '');
      setParticipantStatus(user.participantStatus || 'student');
      setCollege(user.college || (user.participantStatus === 'professional' ? '' : user.organization || ''));
      setCollegeId(user.collegeId || undefined);
      setDegree(user.degree || '');
      setGraduationYear(
        user.graduationYear !== undefined && user.graduationYear !== null ? user.graduationYear : ''
      );
      setJobRole(user.jobRole || '');
      setOrganization(user.organization || '');
      if (user.futurePlan) setFuturePlan(user.futurePlan);
      if (user.abroadTargetCountries) setAbroadCountries(user.abroadTargetCountries);
      if (user.abroadTargetIntake) setAbroadIntake(user.abroadTargetIntake);
      if (user.abroadTargetDegree) setAbroadDegree(user.abroadTargetDegree);
      if (user.linkedinUrl) setLinkedinUrl(user.linkedinUrl);
      if (user.githubUrl) setGithubUrl(user.githubUrl);
      if (user.resumeUrl) setResumeUrl(user.resumeUrl);
      if (typeof user.shareWithSponsors === 'boolean') setShareWithSponsors(user.shareWithSponsors);
    }
  }, [user]);

  const isAcademic = isInstitutionParticipant(participantStatus);

  const handleCountryToggle = (country: string) => {
    setAbroadCountries((prev) =>
      prev.includes(country) ? prev.filter((c) => c !== country) : [...prev, country]
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSuccessMsg('');
    setErrorMsg('');

    // Pre-flight validation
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

    try {
      const payload: Record<string, unknown> = {
        fullName: fullName.trim(),
        phone: phone.trim(),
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
      onProfileUpdated?.({
        fullName: fullName.trim(),
        phone: phone.trim(),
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
      });
    } catch (err: any) {
      setErrorMsg(err.message || 'Unable to save profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="dash-card">
      {/* Header */}
      <div style={{ marginBottom: '16px' }}>
        <p className="dash-eyebrow" style={{ margin: 0 }}>// BUILDER PROFILE</p>
        <h2 className="dash-panel-title" style={{ margin: '2px 0 4px' }}>My Profile</h2>
        <p className="dash-subtitle" style={{ margin: 0 }}>
          Manage your personal details, profession, institution, and career preferences.
        </p>
      </div>

      {/* Feedback alerts */}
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
        className="dash-no-wrap"
        style={{
          display: 'flex',
          flexDirection: 'column',
          flexWrap: 'nowrap',
          gap: '18px',
        }}
      >
        {/* Section 1: Basic Information */}
        <div style={{ borderTop: '1px solid #E2E8F0', paddingTop: '14px' }}>
          <h3 style={{
            fontSize: '11.5px',
            fontFamily: "'JetBrains Mono', monospace",
            fontWeight: 800,
            color: '#0B0F19',
            margin: '0 0 10px',
            textTransform: 'uppercase',
            letterSpacing: '0.04em',
          }}>
            1. Basic Information
          </h3>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '12px 16px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, fontFamily: "'JetBrains Mono', monospace", marginBottom: '4px', color: '#334155' }}>
                FULL NAME *
              </label>
              <input
                maxLength={100}
                minLength={2}
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Your full name"
                style={{ width: '100%', padding: '9px 12px', borderRadius: '6px', border: '1px solid #CBD5E1', fontSize: '13px', boxSizing: 'border-box' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, fontFamily: "'JetBrains Mono', monospace", marginBottom: '4px', color: '#334155' }}>
                EMAIL ADDRESS
              </label>
              <input
                type="email"
                disabled
                value={user?.email || ''}
                style={{ width: '100%', padding: '9px 12px', borderRadius: '6px', border: '1px solid #E2E8F0', background: '#F8FAFC', color: '#64748B', fontSize: '13px', boxSizing: 'border-box' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, fontFamily: "'JetBrains Mono', monospace", marginBottom: '4px', color: '#334155' }}>
                PHONE NUMBER
              </label>
              <input
                maxLength={15}
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="e.g. 9876543210"
                style={{ width: '100%', padding: '9px 12px', borderRadius: '6px', border: '1px solid #CBD5E1', fontSize: '13px', boxSizing: 'border-box' }}
              />
            </div>
          </div>
        </div>

        {/* Section 2: Profession & Affiliation */}
        <div style={{ borderTop: '1px solid #E2E8F0', paddingTop: '14px' }}>
          <h3 style={{
            fontSize: '11.5px',
            fontFamily: "'JetBrains Mono', monospace",
            fontWeight: 800,
            color: '#0B0F19',
            margin: '0 0 10px',
            textTransform: 'uppercase',
            letterSpacing: '0.04em',
          }}>
            2. Profession & Affiliation
          </h3>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            {/* Status / Profession selector */}
            <div style={{ maxWidth: '420px' }}>
              <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, fontFamily: "'JetBrains Mono', monospace", marginBottom: '4px', color: '#334155' }}>
                PARTICIPANT STATUS / PROFESSION *
              </label>
              <select
                value={participantStatus}
                onChange={(e) => setParticipantStatus(e.target.value as ParticipantStatus)}
                style={{
                  width: '100%',
                  padding: '9px 12px',
                  borderRadius: '6px',
                  border: '1px solid #CBD5E1',
                  fontSize: '13px',
                  background: '#FFFFFF',
                  color: '#0B0F19',
                  boxSizing: 'border-box',
                }}
              >
                {PARTICIPANT_STATUSES.map((key) => (
                  <option key={key} value={key}>
                    {PARTICIPANT_STATUS_LABELS[key]}
                  </option>
                ))}
              </select>
            </div>

            {/* Academic fields: Student or Alumni */}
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
                  <label style={{ display: 'block', fontSize: '10.5px', fontWeight: 700, fontFamily: "'JetBrains Mono', monospace", marginBottom: '6px', color: '#334155' }}>
                    {participantStatus === 'alumni' ? 'FORMER INSTITUTION / COLLEGE *' : 'CURRENT INSTITUTION / COLLEGE *'}
                  </label>
                  <CollegeTypeahead
                    value={college}
                    collegeId={collegeId}
                    onChange={(cName, cId) => {
                      setCollege(cName);
                      setCollegeId(cId);
                    }}
                    required={participantStatus === 'student'}
                    placeholder="Search or select college (e.g. Chalapathi, IIT, NIT, BITS)..."
                    apiBase={apiBase}
                  />
                  <span style={{ fontSize: '11px', color: '#64748B', marginTop: '4px', display: 'block' }}>
                    Search across 14,000+ accredited Indian universities and colleges, or add an unlisted campus.
                  </span>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '12px 16px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '10.5px', fontWeight: 700, fontFamily: "'JetBrains Mono', monospace", marginBottom: '4px', color: '#334155' }}>
                      DEGREE PROGRAM {participantStatus === 'student' ? '*' : '(OPTIONAL)'}
                    </label>
                    <input
                      maxLength={100}
                      type="text"
                      required={participantStatus === 'student'}
                      value={degree}
                      onChange={(e) => setDegree(e.target.value)}
                      placeholder="e.g. B.Tech Computer Science / BCA / MCA"
                      style={{ width: '100%', padding: '9px 12px', borderRadius: '6px', border: '1px solid #CBD5E1', fontSize: '13px', background: '#FFFFFF', boxSizing: 'border-box' }}
                    />
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '10.5px', fontWeight: 700, fontFamily: "'JetBrains Mono', monospace", marginBottom: '4px', color: '#334155' }}>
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
                      style={{ width: '100%', padding: '9px 12px', borderRadius: '6px', border: '1px solid #CBD5E1', fontSize: '13px', background: '#FFFFFF', boxSizing: 'border-box' }}
                    />
                  </div>
                </div>
              </div>
            ) : (
              /* Non-academic fields: Professional or Independent */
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
                  <label style={{ display: 'block', fontSize: '10.5px', fontWeight: 700, fontFamily: "'JetBrains Mono', monospace", marginBottom: '4px', color: '#334155' }}>
                    COMPANY / ORGANIZATION {participantStatus === 'professional' ? '*' : '(OPTIONAL)'}
                  </label>
                  <input
                    maxLength={200}
                    type="text"
                    required={participantStatus === 'professional'}
                    value={organization}
                    onChange={(e) => setOrganization(e.target.value)}
                    placeholder="e.g. Google / Microsoft / Startup / Self-Employed"
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '6px', border: '1px solid #CBD5E1', fontSize: '13px', background: '#FFFFFF', boxSizing: 'border-box' }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '10.5px', fontWeight: 700, fontFamily: "'JetBrains Mono', monospace", marginBottom: '4px', color: '#334155' }}>
                    JOB ROLE / TITLE {participantStatus === 'professional' ? '*' : '(OPTIONAL)'}
                  </label>
                  <input
                    maxLength={100}
                    type="text"
                    required={participantStatus === 'professional'}
                    value={jobRole}
                    onChange={(e) => setJobRole(e.target.value)}
                    placeholder="e.g. Software Engineer / Product Designer / Architect"
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '6px', border: '1px solid #CBD5E1', fontSize: '13px', background: '#FFFFFF', boxSizing: 'border-box' }}
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Section 3: Future Plans & Aspirations */}
        <div style={{ borderTop: '1px solid #E2E8F0', paddingTop: '14px' }}>
          <h3 style={{
            fontSize: '11.5px',
            fontFamily: "'JetBrains Mono', monospace",
            fontWeight: 800,
            color: '#0B0F19',
            margin: '0 0 10px',
            textTransform: 'uppercase',
            letterSpacing: '0.04em',
          }}>
            3. Future Plans & Aspirations
          </h3>

          <div>
            <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, fontFamily: "'JetBrains Mono', monospace", marginBottom: '5px', color: '#334155' }}>
              WHAT ARE YOUR IMMEDIATE FUTURE PLANS?
            </label>
            <select
              value={futurePlan}
              onChange={(e) => setFuturePlan(e.target.value)}
              style={{
                width: '100%',
                maxWidth: '560px',
                padding: '9px 12px',
                borderRadius: '6px',
                border: '1px solid #CBD5E1',
                fontSize: '13px',
                background: '#FFFFFF',
                color: '#0B0F19',
                boxSizing: 'border-box',
              }}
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

          {/* Conditional Abroad Study questions */}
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
                <label style={{ display: 'block', fontSize: '10.5px', fontWeight: 700, fontFamily: "'JetBrains Mono', monospace", marginBottom: '6px', color: '#334155' }}>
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
                  <label style={{ display: 'block', fontSize: '10.5px', fontWeight: 700, fontFamily: "'JetBrains Mono', monospace", marginBottom: '4px', color: '#334155' }}>
                    TARGET INTAKE
                  </label>
                  <select
                    value={abroadIntake}
                    onChange={(e) => setAbroadIntake(e.target.value)}
                    style={{ width: '100%', padding: '8px 11px', borderRadius: '5px', border: '1px solid #CBD5E1', fontSize: '12.5px', background: '#FFF', boxSizing: 'border-box' }}
                  >
                    <option value="">Select intake year...</option>
                    {INTAKE_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '10.5px', fontWeight: 700, fontFamily: "'JetBrains Mono', monospace", marginBottom: '4px', color: '#334155' }}>
                    TARGET DEGREE / FIELD
                  </label>
                  <input
                    type="text"
                    value={abroadDegree}
                    onChange={(e) => setAbroadDegree(e.target.value)}
                    placeholder="e.g. MS in Computer Science / AI / Robotics"
                    style={{ width: '100%', padding: '8px 11px', borderRadius: '5px', border: '1px solid #CBD5E1', fontSize: '12.5px', boxSizing: 'border-box' }}
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Section 4: Professional Links & Resume */}
        <div style={{ borderTop: '1px solid #E2E8F0', paddingTop: '14px' }}>
          <h3 style={{
            fontSize: '11.5px',
            fontFamily: "'JetBrains Mono', monospace",
            fontWeight: 800,
            color: '#0B0F19',
            margin: '0 0 10px',
            textTransform: 'uppercase',
            letterSpacing: '0.04em',
          }}>
            4. Links & Resume
          </h3>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '12px 16px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, fontFamily: "'JetBrains Mono', monospace", marginBottom: '4px', color: '#334155' }}>
                LINKEDIN PROFILE URL
              </label>
              <input
                maxLength={300}
                type="url"
                value={linkedinUrl}
                onChange={(e) => setLinkedinUrl(e.target.value)}
                placeholder="https://linkedin.com/in/yourprofile"
                style={{ width: '100%', padding: '9px 12px', borderRadius: '6px', border: '1px solid #CBD5E1', fontSize: '12.5px', boxSizing: 'border-box' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, fontFamily: "'JetBrains Mono', monospace", marginBottom: '4px', color: '#334155' }}>
                GITHUB PROFILE URL
              </label>
              <input
                maxLength={300}
                type="url"
                value={githubUrl}
                onChange={(e) => setGithubUrl(e.target.value)}
                placeholder="https://github.com/yourhandle"
                style={{ width: '100%', padding: '9px 12px', borderRadius: '6px', border: '1px solid #CBD5E1', fontSize: '12.5px', boxSizing: 'border-box' }}
              />
            </div>

            <div style={{ gridColumn: '1 / -1' }}>
              <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, fontFamily: "'JetBrains Mono', monospace", marginBottom: '4px', color: '#334155' }}>
                RESUME LINK (GOOGLE DRIVE / NOTION / PUBLIC LINK)
              </label>
              <input
                maxLength={500}
                type="url"
                value={resumeUrl}
                onChange={(e) => setResumeUrl(e.target.value)}
                placeholder="https://drive.google.com/file/d/..."
                style={{ width: '100%', padding: '9px 12px', borderRadius: '6px', border: '1px solid #CBD5E1', fontSize: '12.5px', boxSizing: 'border-box' }}
              />
            </div>
          </div>
        </div>

        {/* Submit Action */}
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
      </form>
      <p className="profile-privacy-link">
        Privacy choices are managed separately. <a href="#privacy">Manage privacy choices →</a>
      </p>
    </section>
  );
}
