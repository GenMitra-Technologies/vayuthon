import React, { useState, useEffect } from 'react';

interface LeaderboardItem {
  rank: number;
  id: string;
  name: string;
  college?: string | null;
  paidCount: number;
}

export default function AmbassadorPortal() {
  const [activeTab, setActiveTab] = useState<'student_ambassador' | 'influencer'>('student_ambassador');
  const [studentLeaderboard, setStudentLeaderboard] = useState<LeaderboardItem[]>([]);
  const [influencerLeaderboard, setInfluencerLeaderboard] = useState<LeaderboardItem[]>([]);
  const [contestEndAt, setContestEndAt] = useState<string | null>(null);
  const [milestones, setMilestones] = useState<number[]>([5, 10, 20]);
  const [loadingLb, setLoadingLb] = useState(true);

  // Form State
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [college, setCollege] = useState('');
  const [year, setYear] = useState('3rd Year');
  const [type, setType] = useState<'student_ambassador' | 'influencer'>('student_ambassador');
  const [instagram, setInstagram] = useState('');
  const [linkedin, setLinkedin] = useState('');
  const [twitter, setTwitter] = useState('');
  const [audienceSize, setAudienceSize] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const apiBase = (typeof window !== 'undefined' && (window as any).PUBLIC_API_URL) || import.meta.env.PUBLIC_API_URL || 'https://vayuthonapi.genmitra.com';

  useEffect(() => {
    fetchLeaderboard();
  }, []);

  const fetchLeaderboard = async () => {
    setLoadingLb(true);
    try {
      const res = await fetch(`${apiBase}/api/ambassadors/leaderboard`);
      if (res.ok) {
        const data = await res.json();
        setStudentLeaderboard(data.studentAmbassadors || []);
        setInfluencerLeaderboard(data.influencers || []);
        if (data.contestEndAt) setContestEndAt(data.contestEndAt);
        if (Array.isArray(data.milestoneThresholds)) setMilestones(data.milestoneThresholds);
      }
    } catch (_) {}
    finally {
      setLoadingLb(false);
    }
  };

  const handleApply = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);

    try {
      const socialHandles: Record<string, string> = {};
      if (instagram.trim()) socialHandles.instagram = instagram.trim();
      if (linkedin.trim()) socialHandles.linkedin = linkedin.trim();
      if (twitter.trim()) socialHandles.twitter = twitter.trim();

      const res = await fetch(`${apiBase}/api/ambassadors/apply`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          editionSlug: '2026',
          name: name.trim(),
          email: email.trim().toLowerCase(),
          phone: phone.trim(),
          college: college.trim() || undefined,
          year: year.trim() || undefined,
          type,
          socialHandles,
          audienceSize: audienceSize.trim() || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to submit application.');
      }

      setSubmitSuccess(true);
      setName('');
      setEmail('');
      setPhone('');
      setCollege('');
      setInstagram('');
      setLinkedin('');
      setTwitter('');
      setAudienceSize('');
    } catch (err: any) {
      setErrorMsg(err.message || 'Error submitting application.');
    } finally {
      setSubmitting(false);
    }
  };

  const currentLeaderboard = activeTab === 'student_ambassador' ? studentLeaderboard : influencerLeaderboard;

  return (
    <div style={{ maxWidth: '1100px', margin: '0 auto', padding: '40px 20px', fontFamily: "'Inter', sans-serif" }}>
      {/* Hero Header */}
      <div style={{ textAlign: 'center', marginBottom: '40px' }}>
        <span style={{
          fontFamily: "'JetBrains Mono', monospace",
          fontSize: '12px',
          fontWeight: 800,
          color: '#FF5500',
          letterSpacing: '0.08em',
          textTransform: 'uppercase',
          display: 'inline-block',
          marginBottom: '8px',
        }}>
          // OFFICIAL OUTREACH PROGRAM
        </span>
        <h1 style={{
          fontFamily: "'Space Grotesk', sans-serif",
          fontSize: '36px',
          fontWeight: 800,
          color: '#0B0F19',
          letterSpacing: '-0.02em',
          margin: '0 0 14px',
        }}>
          VAYUTHON 2026 Ambassador & Creator Program
        </h1>
        <p style={{ fontSize: '16px', color: '#64748B', maxWidth: '720px', margin: '0 auto 20px', lineHeight: 1.6 }}>
          Empower student builders from your campus and community. Lead registrations, track referrals in real time, and unlock milestone rewards and exclusive event access.
        </p>

        {/* Pricing Notice Badge */}
        <div style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '8px',
          background: '#FFF7ED',
          border: '1px solid #FED7AA',
          padding: '8px 18px',
          borderRadius: '999px',
          fontSize: '13px',
          color: '#9A3412',
          fontWeight: 700,
        }}>
          <span>⚡</span>
          <span>Flat ₹999 per squad &bull; Lunch and dinner included for all members &bull; 19–20 Dec 2026</span>
        </div>
      </div>

      {/* Milestone Thresholds Banner */}
      <div style={{
        background: '#FFFFFF',
        border: '1.5px solid #E2E8F0',
        borderRadius: '16px',
        padding: '24px',
        marginBottom: '40px',
        boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.05)',
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '16px' }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 800, color: '#0B0F19', fontFamily: "'Space Grotesk', sans-serif" }}>
              Ambassador Milestone Rewards
            </h3>
            <p style={{ margin: '4px 0 0', fontSize: '13px', color: '#64748B' }}>
              Refer confirmed paid squads to unlock tiers. Referrals must complete payment to count.
            </p>
          </div>
          {contestEndAt && (
            <div style={{
              background: '#FEF2F2',
              border: '1px solid #FECACA',
              padding: '6px 14px',
              borderRadius: '8px',
              fontSize: '12px',
              color: '#B91C1C',
              fontWeight: 700,
            }}>
              Contest Cutoff: {new Date(contestEndAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
            </div>
          )}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px' }}>
          {milestones.map((thresh, idx) => (
            <div key={thresh} style={{
              background: '#F8FAFC',
              border: '1px solid #CBD5E1',
              borderRadius: '12px',
              padding: '16px',
            }}>
              <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', fontWeight: 800, color: '#FF5500' }}>
                TIER {idx + 1}
              </span>
              <div style={{ fontSize: '24px', fontWeight: 800, color: '#0B0F19', margin: '4px 0 2px' }}>
                {thresh} Squads
              </div>
              <div style={{ fontSize: '12.5px', color: '#475569' }}>
                {idx === 0 ? 'Official Certificate & Exclusive Creator Kit' : idx === 1 ? 'VIP Dais Passes & Cash Pool Prize' : 'Grand Podium Recognition & Hardware Grants'}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Grid: Left Column Leaderboard, Right Column Application Form */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '30px', alignItems: 'start' }}>
        
        {/* LEADERBOARD CARD */}
        <div style={{
          background: '#FFFFFF',
          border: '1.5px solid #CBD5E1',
          borderRadius: '16px',
          padding: '28px',
          boxShadow: '4px 4px 0 #0B0F19',
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '18px' }}>
            <h2 style={{
              fontFamily: "'Space Grotesk', sans-serif",
              fontSize: '20px',
              fontWeight: 800,
              color: '#0B0F19',
              margin: 0,
            }}>
              Live Leaderboard
            </h2>
            <span style={{
              fontFamily: "'JetBrains Mono', monospace",
              fontSize: '10.5px',
              padding: '3px 8px',
              background: '#ECFDF5',
              color: '#059669',
              border: '1px solid #A7F3D0',
              borderRadius: '6px',
              fontWeight: 800,
            }}>
              ● TOP 10 LIVE
            </span>
          </div>

          {/* Category Tabs */}
          <div style={{ display: 'flex', gap: '8px', marginBottom: '18px' }}>
            <button
              type="button"
              onClick={() => setActiveTab('student_ambassador')}
              style={{
                flex: 1,
                padding: '9px 12px',
                borderRadius: '8px',
                fontSize: '12.5px',
                fontWeight: 700,
                cursor: 'pointer',
                border: activeTab === 'student_ambassador' ? '1.5px solid #0B0F19' : '1px solid #CBD5E1',
                background: activeTab === 'student_ambassador' ? '#0B0F19' : '#FFFFFF',
                color: activeTab === 'student_ambassador' ? '#FFFFFF' : '#475569',
              }}
            >
              Student Ambassadors
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('influencer')}
              style={{
                flex: 1,
                padding: '9px 12px',
                borderRadius: '8px',
                fontSize: '12.5px',
                fontWeight: 700,
                cursor: 'pointer',
                border: activeTab === 'influencer' ? '1.5px solid #0B0F19' : '1px solid #CBD5E1',
                background: activeTab === 'influencer' ? '#0B0F19' : '#FFFFFF',
                color: activeTab === 'influencer' ? '#FFFFFF' : '#475569',
              }}
            >
              Creators & Influencers
            </button>
          </div>

          {loadingLb ? (
            <div style={{ textAlign: 'center', padding: '36px 0', color: '#64748B', fontSize: '14px' }}>
              Loading standings…
            </div>
          ) : currentLeaderboard.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '36px 20px', color: '#64748B', fontSize: '13.5px', background: '#F8FAFC', borderRadius: '10px' }}>
              No referrals recorded yet. Be the first to refer squads and top the podium!
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {currentLeaderboard.map((item) => (
                <div
                  key={item.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '12px 14px',
                    borderRadius: '10px',
                    background: item.rank === 1 ? '#FFFBEB' : item.rank === 2 ? '#F8FAFC' : item.rank === 3 ? '#FFF7ED' : '#FFFFFF',
                    border: item.rank === 1 ? '1.5px solid #FCD34D' : item.rank === 2 ? '1.5px solid #CBD5E1' : item.rank === 3 ? '1.5px solid #FDBA74' : '1px solid #E2E8F0',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
                    <span style={{
                      width: '26px',
                      height: '26px',
                      borderRadius: '50%',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '12px',
                      fontWeight: 800,
                      background: item.rank === 1 ? '#F59E0B' : item.rank === 2 ? '#64748B' : item.rank === 3 ? '#D97706' : '#F1F5F9',
                      color: item.rank <= 3 ? '#FFFFFF' : '#475569',
                    }}>
                      {item.rank}
                    </span>
                    <div style={{ minWidth: 0 }}>
                      <strong style={{ fontSize: '13.5px', color: '#0F172A', display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {item.name}
                      </strong>
                      {item.college && (
                        <span style={{ fontSize: '11.5px', color: '#64748B', display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {item.college}
                        </span>
                      )}
                    </div>
                  </div>

                  <div style={{ textAlign: 'right', flexShrink: 0 }}>
                    <span style={{ fontSize: '17px', fontWeight: 800, color: '#0B0F19', fontFamily: "'Space Grotesk', sans-serif" }}>
                      {item.paidCount}
                    </span>
                    <span style={{ fontSize: '11px', color: '#64748B', display: 'block' }}>
                      squads
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* APPLICATION FORM CARD */}
        <div style={{
          background: '#FFFFFF',
          border: '1.5px solid #CBD5E1',
          borderRadius: '16px',
          padding: '28px',
          boxShadow: '4px 4px 0 #0B0F19',
        }}>
          <h2 style={{
            fontFamily: "'Space Grotesk', sans-serif",
            fontSize: '20px',
            fontWeight: 800,
            color: '#0B0F19',
            margin: '0 0 6px',
          }}>
            Apply as Ambassador
          </h2>
          <p style={{ fontSize: '13px', color: '#64748B', margin: '0 0 20px', lineHeight: 1.5 }}>
            Fill out the form below. Once approved by event operations, you will receive a unique referral link and dashboard.
          </p>

          {submitSuccess && (
            <div style={{
              background: '#ECFDF5',
              border: '1.5px solid #10B981',
              borderRadius: '10px',
              padding: '16px',
              color: '#065F46',
              marginBottom: '20px',
              fontSize: '13.5px',
              lineHeight: 1.5,
            }}>
              <strong>✓ Application Submitted!</strong><br />
              Thank you for applying to be a VAYUTHON 2026 Ambassador. Our operations team will review your application and email you your unique referral code.
            </div>
          )}

          {errorMsg && (
            <div style={{
              background: '#FEF2F2',
              border: '1px solid #FCA5A5',
              borderRadius: '10px',
              padding: '12px 14px',
              color: '#991B1B',
              marginBottom: '18px',
              fontSize: '13px',
            }}>
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleApply} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>
                FULL NAME *
              </label>
              <input
                required
                minLength={2}
                maxLength={100}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Aarav Patel"
                style={{ width: '100%', padding: '9px 12px', border: '1px solid #CBD5E1', borderRadius: '8px', fontSize: '13px', boxSizing: 'border-box' }}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>
                  EMAIL ADDRESS *
                </label>
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@college.edu"
                  style={{ width: '100%', padding: '9px 12px', border: '1px solid #CBD5E1', borderRadius: '8px', fontSize: '13px', boxSizing: 'border-box' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>
                  PHONE NUMBER *
                </label>
                <input
                  required
                  type="tel"
                  minLength={10}
                  maxLength={15}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="9876543210"
                  style={{ width: '100%', padding: '9px 12px', border: '1px solid #CBD5E1', borderRadius: '8px', fontSize: '13px', boxSizing: 'border-box' }}
                />
              </div>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>
                AMBASSADOR TRACK *
              </label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as any)}
                style={{ width: '100%', padding: '9px 12px', border: '1px solid #CBD5E1', borderRadius: '8px', fontSize: '13px', background: '#FFFFFF', boxSizing: 'border-box' }}
              >
                <option value="student_ambassador">Student Ambassador (Campus Leader / Club Representative)</option>
                <option value="influencer">Content Creator / Tech Community Influencer</option>
              </select>
            </div>

            {type === 'student_ambassador' && (
              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '12px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>
                    COLLEGE / UNIVERSITY *
                  </label>
                  <input
                    required={type === 'student_ambassador'}
                    value={college}
                    onChange={(e) => setCollege(e.target.value)}
                    placeholder="e.g. Chalapathi University"
                    style={{ width: '100%', padding: '9px 12px', border: '1px solid #CBD5E1', borderRadius: '8px', fontSize: '13px', boxSizing: 'border-box' }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>
                    YEAR
                  </label>
                  <select
                    value={year}
                    onChange={(e) => setYear(e.target.value)}
                    style={{ width: '100%', padding: '9px 12px', border: '1px solid #CBD5E1', borderRadius: '8px', fontSize: '13px', background: '#FFFFFF', boxSizing: 'border-box' }}
                  >
                    <option value="1st Year">1st Year</option>
                    <option value="2nd Year">2nd Year</option>
                    <option value="3rd Year">3rd Year</option>
                    <option value="4th Year">4th Year</option>
                    <option value="Postgraduate">Postgraduate</option>
                  </select>
                </div>
              </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>
                  INSTAGRAM HANDLE
                </label>
                <input
                  value={instagram}
                  onChange={(e) => setInstagram(e.target.value)}
                  placeholder="@yourhandle"
                  style={{ width: '100%', padding: '9px 12px', border: '1px solid #CBD5E1', borderRadius: '8px', fontSize: '13px', boxSizing: 'border-box' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>
                  LINKEDIN PROFILE
                </label>
                <input
                  value={linkedin}
                  onChange={(e) => setLinkedin(e.target.value)}
                  placeholder="linkedin.com/in/..."
                  style={{ width: '100%', padding: '9px 12px', border: '1px solid #CBD5E1', borderRadius: '8px', fontSize: '13px', boxSizing: 'border-box' }}
                />
              </div>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>
                ESTIMATED AUDIENCE / NETWORK REACH
              </label>
              <input
                value={audienceSize}
                onChange={(e) => setAudienceSize(e.target.value)}
                placeholder="e.g. 500+ college peers, 10K followers, or club lead"
                style={{ width: '100%', padding: '9px 12px', border: '1px solid #CBD5E1', borderRadius: '8px', fontSize: '13px', boxSizing: 'border-box' }}
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              style={{
                marginTop: '10px',
                padding: '12px 20px',
                background: '#FF5500',
                color: '#FFFFFF',
                border: 'none',
                borderRadius: '8px',
                fontWeight: 800,
                fontSize: '14px',
                cursor: submitting ? 'not-allowed' : 'pointer',
                fontFamily: "'Space Grotesk', sans-serif",
                boxShadow: '0 2px 4px rgba(255, 85, 0, 0.25)',
              }}
            >
              {submitting ? 'Submitting Application…' : 'Submit Ambassador Application →'}
            </button>
          </form>
        </div>

      </div>
    </div>
  );
}

