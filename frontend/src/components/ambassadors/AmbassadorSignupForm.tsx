import React, { useState, useEffect, useRef } from 'react';
import {
  validateIndianPhone,
  validateEmail,
  validateFullName,
  sanitizePhone,
  sanitizeEmail,
} from '../../utils/validations';

const INDIAN_STATES = [
  'Andhra Pradesh',
  'Telangana',
  'Karnataka',
  'Tamil Nadu',
  'Maharashtra',
  'Kerala',
  'Delhi NCR',
  'Gujarat',
  'Madhya Pradesh',
  'Odisha',
  'Punjab',
  'Rajasthan',
  'Uttar Pradesh',
  'West Bengal',
  'Assam',
  'Bihar',
  'Chandigarh',
  'Chhattisgarh',
  'Goa',
  'Haryana',
  'Himachal Pradesh',
  'Jammu and Kashmir',
  'Jharkhand',
  'Uttarakhand',
  'Other State / UT',
] as const;

// Linked list of Degrees and their corresponding allowed years
const DEGREE_PROGRAMS: Record<string, string[]> = {
  'B.Tech / B.E. (4 Years)': ['1st Year', '2nd Year', '3rd Year', '4th Year'],
  'BCA / B.Sc / B.Com (3 Years)': ['1st Year', '2nd Year', '3rd Year'],
  'MCA / MBA (2 Years)': ['1st Year', '2nd Year'],
  'M.Tech / M.E. / MS (2 Years)': ['1st Year', '2nd Year'],
  'Diploma / Polytechnic (3 Years)': ['1st Year', '2nd Year', '3rd Year'],
  'Integrated Dual Degree (5 Years)': ['1st Year', '2nd Year', '3rd Year', '4th Year', '5th Year'],
  'PhD / Research Scholar': ['Coursework Stage (1st-2nd Year)', 'Research Stage (3rd+ Year)'],
  'Other / Self-Taught': ['Current Student', 'Recent Graduate'],
};

const CREATOR_PLATFORMS: Record<string, string[]> = {
  'Instagram / Reels': ['< 2K followers', '2K - 10K followers', '10K - 50K followers', '50K+ followers'],
  'YouTube / Tech Video': ['< 1K subscribers', '1K - 5K subscribers', '5K - 25K subscribers', '25K+ subscribers'],
  'LinkedIn / Professional': ['< 1K connections', '1K - 5K connections', '5K - 15K connections', '15K+ connections'],
  'X (Twitter) / Dev Community': ['< 1K followers', '1K - 5K followers', '5K - 20K followers', '20K+ followers'],
  'College Club / WhatsApp / Discord': ['50 - 200 members', '200 - 500 members', '500 - 2,000 members', '2,000+ members'],
};

interface CollegeSearchResult {
  id: string;
  name: string;
  city?: string;
  state?: string;
}

export default function AmbassadorSignupForm() {
  // Track selection
  const [type, setType] = useState<'student_ambassador' | 'influencer'>('student_ambassador');

  // Personal Info
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');

  // Linked List 1: State -> College Selection
  const [selectedState, setSelectedState] = useState<string>('Andhra Pradesh');
  const [collegeQuery, setCollegeQuery] = useState('');
  const [collegeResults, setCollegeResults] = useState<CollegeSearchResult[]>([]);
  const [selectedCollege, setSelectedCollege] = useState<CollegeSearchResult | null>(null);
  const [isCustomCollege, setIsCustomCollege] = useState(false);
  const [customCollegeName, setCustomCollegeName] = useState('');
  const [customCity, setCustomCity] = useState('');
  const [collegeDropdownOpen, setCollegeDropdownOpen] = useState(false);
  const [loadingColleges, setLoadingColleges] = useState(false);
  const collegeDropdownRef = useRef<HTMLDivElement>(null);

  // Linked List 2: Degree -> Year of Study
  const degreeOptions = Object.keys(DEGREE_PROGRAMS);
  const [selectedDegree, setSelectedDegree] = useState<string>(degreeOptions[0]);
  const availableYears = DEGREE_PROGRAMS[selectedDegree] || DEGREE_PROGRAMS['B.Tech / B.E. (4 Years)'];
  const [selectedYear, setSelectedYear] = useState<string>(availableYears[2] || availableYears[0]); // default 3rd Year

  // Linked List 3: Creator Platform -> Audience Bracket
  const creatorPlatformOptions = Object.keys(CREATOR_PLATFORMS);
  const [selectedPlatform, setSelectedPlatform] = useState<string>(creatorPlatformOptions[0]);
  const audienceBrackets = CREATOR_PLATFORMS[selectedPlatform] || CREATOR_PLATFORMS['Instagram / Reels'];
  const [selectedAudienceBracket, setSelectedAudienceBracket] = useState<string>(audienceBrackets[1]);

  // Social handles & Details
  const [instagram, setInstagram] = useState('');
  const [linkedin, setLinkedin] = useState('');
  const [twitter, setTwitter] = useState('');
  const [campusClubRole, setCampusClubRole] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);

  // Validation States
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState(false);
  const [submittedEmail, setSubmittedEmail] = useState('');
  const [apiError, setApiError] = useState<string | null>(null);

  const apiBase =
    (typeof window !== 'undefined' && (window as any).PUBLIC_API_URL) ||
    import.meta.env.PUBLIC_API_URL ||
    'https://vayuthonapi.genmitra.com';

  // Synchronize available years when degree changes
  useEffect(() => {
    const years = DEGREE_PROGRAMS[selectedDegree] || [];
    if (!years.includes(selectedYear)) {
      setSelectedYear(years[years.length > 2 ? 2 : 0] || years[0] || '1st Year');
    }
  }, [selectedDegree]);

  // Synchronize audience brackets when creator platform changes
  useEffect(() => {
    const brackets = CREATOR_PLATFORMS[selectedPlatform] || [];
    if (!brackets.includes(selectedAudienceBracket)) {
      setSelectedAudienceBracket(brackets[1] || brackets[0] || '');
    }
  }, [selectedPlatform]);

  // College search debounce (queries database)
  useEffect(() => {
    if (isCustomCollege || selectedCollege || !collegeQuery.trim()) {
      setCollegeResults([]);
      return;
    }

    const timer = setTimeout(async () => {
      setLoadingColleges(true);
      try {
        const query = encodeURIComponent(collegeQuery.trim());
        const res = await fetch(`${apiBase}/api/colleges/search?q=${query}&limit=12`);
        if (res.ok) {
          const data = await res.json();
          if (data.success && Array.isArray(data.colleges)) {
            // Sort to prioritize colleges matching the selected state
            const sorted = [...data.colleges].sort((a, b) => {
              const aState = (a.state || '').toLowerCase() === selectedState.toLowerCase() ? 1 : 0;
              const bState = (b.state || '').toLowerCase() === selectedState.toLowerCase() ? 1 : 0;
              return bState - aState;
            });
            setCollegeResults(sorted);
            setCollegeDropdownOpen(true);
          }
        }
      } catch (err) {
        console.error('Error fetching colleges:', err);
      } finally {
        setLoadingColleges(false);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [collegeQuery, selectedState, isCustomCollege, selectedCollege]);

  // Handle outside click for college dropdown
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (collegeDropdownRef.current && !collegeDropdownRef.current.contains(e.target as Node)) {
        setCollegeDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Field validation function
  const validateField = (field: string, val?: any): string => {
    switch (field) {
      case 'name': {
        const res = validateFullName(val !== undefined ? val : name, 'Full Name');
        return res.valid ? '' : res.error || 'Invalid name';
      }
      case 'email': {
        const res = validateEmail(val !== undefined ? val : email);
        return res.valid ? '' : res.error || 'Invalid email address';
      }
      case 'phone': {
        const res = validateIndianPhone(val !== undefined ? val : phone, 'WhatsApp / Phone Number');
        return res.valid ? '' : res.error || 'Invalid phone number';
      }
      case 'college': {
        if (type !== 'student_ambassador') return '';
        if (isCustomCollege) {
          if (!customCollegeName.trim() || customCollegeName.trim().length < 3) {
            return 'Please enter your full college name (minimum 3 characters).';
          }
          if (!customCity.trim()) {
            return 'Please enter your college city / campus location.';
          }
        } else if (!selectedCollege && (!collegeQuery.trim() || collegeQuery.trim().length < 2)) {
          return 'Please select your college from the list or choose unlisted college.';
        }
        return '';
      }
      case 'social': {
        // At least one social handle or profile URL must be provided
        const hasSocial =
          Boolean(instagram.trim()) ||
          Boolean(linkedin.trim()) ||
          Boolean(twitter.trim()) ||
          Boolean(campusClubRole.trim());
        if (!hasSocial) {
          return 'Please provide at least one social handle, profile link, or campus club role.';
        }
        return '';
      }
      case 'terms': {
        if (!(val !== undefined ? val : termsAccepted)) {
          return 'You must agree to the Contest Rules to apply.';
        }
        return '';
      }
      default:
        return '';
    }
  };

  // Run validation across all fields
  const validateAll = (): boolean => {
    const newErrors: Record<string, string> = {
      name: validateField('name', name),
      email: validateField('email', email),
      phone: validateField('phone', phone),
      college: validateField('college'),
      social: validateField('social'),
      terms: validateField('terms', termsAccepted),
    };

    // Filter empty errors
    const filtered: Record<string, string> = {};
    let hasError = false;
    Object.keys(newErrors).forEach((key) => {
      if (newErrors[key]) {
        filtered[key] = newErrors[key];
        hasError = true;
      }
    });

    setErrors(filtered);
    setTouched({
      name: true,
      email: true,
      phone: true,
      college: true,
      social: true,
      terms: true,
    });

    return !hasError;
  };

  const handleBlur = (field: string) => {
    setTouched((prev) => ({ ...prev, [field]: true }));
    const err = validateField(field);
    setErrors((prev) => ({ ...prev, [field]: err }));
  };

  // Submit Handler
  const handleApply = async (e: React.FormEvent) => {
    e.preventDefault();
    setApiError(null);

    const isValid = validateAll();
    if (!isValid) {
      // Scroll to the first error
      const firstErrorField = document.querySelector('[data-has-error="true"]');
      if (firstErrorField) {
        firstErrorField.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      return;
    }

    setSubmitting(true);

    try {
      const socialHandles: Record<string, string> = {};
      if (instagram.trim()) socialHandles.instagram = instagram.trim().replace(/^@/, '');
      if (linkedin.trim()) socialHandles.linkedin = linkedin.trim();
      if (twitter.trim()) socialHandles.twitter = twitter.trim().replace(/^@/, '');
      if (campusClubRole.trim()) socialHandles.campusRole = campusClubRole.trim();
      if (type === 'influencer') {
        socialHandles.primaryPlatform = selectedPlatform;
        socialHandles.audienceBracket = selectedAudienceBracket;
      }

      // Format final college representation
      let finalCollege = '';
      if (type === 'student_ambassador') {
        if (isCustomCollege) {
          finalCollege = `${customCollegeName.trim()}, ${customCity.trim()} (${selectedState})`;
        } else if (selectedCollege) {
          finalCollege = `${selectedCollege.name}${selectedCollege.city ? `, ${selectedCollege.city}` : ''}`;
        } else {
          finalCollege = collegeQuery.trim();
        }
      }

      const audienceDescription =
        type === 'influencer'
          ? `${selectedPlatform} (${selectedAudienceBracket})`
          : campusClubRole.trim() || `${selectedDegree} · ${selectedYear}`;

      const res = await fetch(`${apiBase}/api/ambassadors/apply`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          editionSlug: '2026',
          name: name.trim(),
          email: sanitizeEmail(email),
          phone: sanitizePhone(phone),
          college: finalCollege || undefined,
          year: type === 'student_ambassador' ? `${selectedDegree} - ${selectedYear}` : undefined,
          type,
          socialHandles,
          audienceSize: audienceDescription,
          termsAccepted: true,
          termsVersion: '2026-11-09-v1',
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to submit application. Please review your details.');
      }

      setSubmitSuccess(true);
      setSubmittedEmail(sanitizeEmail(email));
    } catch (err: any) {
      setApiError(err.message || 'Something went wrong while submitting. Please check your connection.');
    } finally {
      setSubmitting(false);
    }
  };

  const inputStyle = (hasErr: boolean): React.CSSProperties => ({
    width: '100%',
    padding: '11px 14px',
    border: `1.5px solid ${hasErr ? '#EF4444' : '#CBD5E1'}`,
    borderRadius: '8px',
    fontSize: '14px',
    boxSizing: 'border-box',
    fontFamily: 'Inter, sans-serif',
    color: '#0B0F19',
    background: '#FFFFFF',
    outline: 'none',
    transition: 'border-color 0.15s ease, box-shadow 0.15s ease',
    boxShadow: hasErr ? '0 0 0 3px rgba(239, 68, 68, 0.1)' : 'none',
  });

  const labelStyle: React.CSSProperties = {
    display: 'block',
    fontSize: '11.5px',
    fontWeight: 800,
    color: '#334155',
    letterSpacing: '0.06em',
    marginBottom: '6px',
    textTransform: 'uppercase',
    fontFamily: "'Space Grotesk', sans-serif",
  };

  const helperStyle: React.CSSProperties = {
    fontSize: '12px',
    color: '#EF4444',
    marginTop: '4px',
    display: 'flex',
    alignItems: 'center',
    gap: '4px',
    fontWeight: 600,
  };

  // SUCCESS STATE
  if (submitSuccess) {
    return (
      <div
        style={{
          background: '#FFFFFF',
          border: '2px solid #16A34A',
          borderRadius: 16,
          padding: '40px 28px',
          textAlign: 'center',
          boxShadow: '4px 4px 0 #15803D',
        }}
      >
        <div
          style={{
            width: 56,
            height: 56,
            margin: '0 auto 16px',
            display: 'grid',
            placeItems: 'center',
            borderRadius: '50%',
            background: '#DCFCE7',
            color: '#15803D',
            fontSize: 26,
            fontWeight: 800,
          }}
        >
          ✓
        </div>
        <span style={{ color: '#15803D', font: "800 11px 'JetBrains Mono', monospace", letterSpacing: '.08em' }}>
          APPLICATION SUBMITTED SUCCESSFULLY
        </span>
        <h2 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: 24, fontWeight: 800, color: '#0B0F19', margin: '8px 0 10px' }}>
          Welcome Aboard!
        </h2>
        <p style={{ color: '#475569', fontSize: 14.5, lineHeight: 1.6, margin: '0 auto 24px', maxWidth: 480 }}>
          Your ambassador application for <strong>{submittedEmail}</strong> has been received. Our operations team will review your application and send your personalized referral code and dashboard credentials within <strong>24–48 hours</strong>.
        </p>

        <div style={{ display: 'flex', justifyContent: 'center', gap: 12, flexWrap: 'wrap' }}>
          <a
            href="/ambassadors/"
            style={{
              padding: '11px 22px',
              background: '#FF5500',
              color: '#FFFFFF',
              borderRadius: 8,
              fontWeight: 800,
              fontSize: 13.5,
              fontFamily: "'Space Grotesk', sans-serif",
              textDecoration: 'none',
              boxShadow: '2px 2px 0 #0B0F19',
            }}
          >
            View Live Standings →
          </a>
          <a
            href="/ambassadors/rules/"
            style={{
              padding: '11px 20px',
              background: '#FFFFFF',
              border: '1.5px solid #CBD5E1',
              color: '#0B0F19',
              borderRadius: 8,
              fontWeight: 700,
              fontSize: 13.5,
              fontFamily: "'Space Grotesk', sans-serif",
              textDecoration: 'none',
            }}
          >
            Review Contest Rules
          </a>
        </div>
      </div>
    );
  }

  // ACTIVE FORM
  return (
    <div>
      {/* Track Selection Tabs */}
      <div style={{ marginBottom: 24 }}>
        <span style={labelStyle}>SELECT AMBASSADOR TRACK *</span>
        <div
          style={{
            display: 'flex',
            gap: 8,
            background: '#F1F5F9',
            borderRadius: 10,
            padding: 4,
          }}
        >
          {(['student_ambassador', 'influencer'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => {
                setType(t);
                // re-validate college when track switches
                setErrors((prev) => {
                  const copy = { ...prev };
                  if (t === 'influencer') delete copy.college;
                  return copy;
                });
              }}
              style={{
                flex: 1,
                padding: '11px 14px',
                border: 'none',
                borderRadius: 8,
                fontWeight: 800,
                fontSize: 13,
                fontFamily: "'Space Grotesk', sans-serif",
                cursor: 'pointer',
                background: type === t ? '#0B0F19' : 'transparent',
                color: type === t ? '#FFFFFF' : '#64748B',
                transition: 'background 0.15s, color 0.15s',
              }}
            >
              {t === 'student_ambassador' ? '🎓 Campus Student Ambassador' : '📣 Tech Creator / Influencer'}
            </button>
          ))}
        </div>
      </div>

      <div style={{ padding: '12px 16px', background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: 8, fontSize: 13, color: '#475569', lineHeight: 1.5, marginBottom: 24 }}>
        {type === 'student_ambassador'
          ? 'Lead the VAYUTHON movement at your college or technical university. Represent your campus, earn squad referral credits, milestone badges, and exclusive certificates.'
          : 'Promote VAYUTHON across your tech community, YouTube channel, Discord, or newsletter. Track squad registrations, unlock milestone prizes, and receive stage honors.'}
      </div>

      <form onSubmit={handleApply} noValidate style={{ display: 'grid', gap: 20 }}>
        {/* Full Name */}
        <div data-has-error={Boolean(touched.name && errors.name)}>
          <label style={labelStyle}>Full Name *</label>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (touched.name) {
                const err = validateField('name', e.target.value);
                setErrors((prev) => ({ ...prev, name: err }));
              }
            }}
            onBlur={() => handleBlur('name')}
            placeholder="e.g. Aarav Sharma"
            style={inputStyle(Boolean(touched.name && errors.name))}
          />
          {touched.name && errors.name && <div style={helperStyle}>⚠️ {errors.name}</div>}
        </div>

        {/* Email & Phone */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16 }}>
          <div data-has-error={Boolean(touched.email && errors.email)}>
            <label style={labelStyle}>Official / College Email Address *</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (touched.email) {
                  const err = validateField('email', e.target.value);
                  setErrors((prev) => ({ ...prev, email: err }));
                }
              }}
              onBlur={() => handleBlur('email')}
              placeholder="you@college.edu or name@gmail.com"
              style={inputStyle(Boolean(touched.email && errors.email))}
            />
            {touched.email && errors.email && <div style={helperStyle}>⚠️ {errors.email}</div>}
          </div>

          <div data-has-error={Boolean(touched.phone && errors.phone)}>
            <label style={labelStyle}>WhatsApp / Mobile Number *</label>
            <div style={{ display: 'flex' }}>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  padding: '0 12px',
                  background: '#F1F5F9',
                  border: '1.5px solid #CBD5E1',
                  borderRight: 'none',
                  borderRadius: '8px 0 0 8px',
                  fontSize: '13px',
                  fontWeight: 700,
                  color: '#475569',
                }}
              >
                +91
              </span>
              <input
                type="tel"
                required
                maxLength={10}
                value={phone}
                onChange={(e) => {
                  const sanitized = sanitizePhone(e.target.value);
                  setPhone(sanitized);
                  if (touched.phone) {
                    const err = validateField('phone', sanitized);
                    setErrors((prev) => ({ ...prev, phone: err }));
                  }
                }}
                onBlur={() => handleBlur('phone')}
                placeholder="9876543210"
                style={{
                  ...inputStyle(Boolean(touched.phone && errors.phone)),
                  borderRadius: '0 8px 8px 0',
                }}
              />
            </div>
            {touched.phone && errors.phone && <div style={helperStyle}>⚠️ {errors.phone}</div>}
          </div>
        </div>

        {/* ======================================================== */}
        {/* LINKED LISTS SECTION: STUDENT AMBASSADOR TRACK           */}
        {/* ======================================================== */}
        {type === 'student_ambassador' && (
          <div
            style={{
              padding: '18px',
              background: '#F8FAFC',
              border: '1.5px solid #E2E8F0',
              borderRadius: '12px',
              display: 'grid',
              gap: 16,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 2 }}>
              <span style={{ fontSize: 16 }}>🏛️</span>
              <h3 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '15px', fontWeight: 800, color: '#0B0F19', margin: 0 }}>
                Campus &amp; Academic Affiliation (Linked Lists)
              </h3>
            </div>

            {/* Linked List 1: State Selection */}
            <div>
              <label style={labelStyle}>Select Campus State *</label>
              <select
                value={selectedState}
                onChange={(e) => {
                  setSelectedState(e.target.value);
                  // Reset selected college if state changes
                  setSelectedCollege(null);
                  setCollegeQuery('');
                }}
                style={inputStyle(false)}
              >
                {INDIAN_STATES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
              <span style={{ fontSize: '11.5px', color: '#64748B', display: 'block', marginTop: 4 }}>
                Institutions in {selectedState} will be prioritized in the search list below.
              </span>
            </div>

            {/* College Search / Select Dropdown */}
            <div ref={collegeDropdownRef} style={{ position: 'relative' }} data-has-error={Boolean(touched.college && errors.college)}>
              <label style={labelStyle}>College / University (Linked to {selectedState}) *</label>

              {!isCustomCollege ? (
                <div>
                  <div style={{ position: 'relative' }}>
                    <input
                      type="text"
                      value={selectedCollege ? `${selectedCollege.name}${selectedCollege.city ? ` (${selectedCollege.city})` : ''}` : collegeQuery}
                      onChange={(e) => {
                        setSelectedCollege(null);
                        setCollegeQuery(e.target.value);
                        setCollegeDropdownOpen(true);
                      }}
                      onFocus={() => {
                        if (!selectedCollege && collegeResults.length > 0) {
                          setCollegeDropdownOpen(true);
                        }
                      }}
                      placeholder={`Search college in ${selectedState} (e.g. Chalapathi, IIT, JNTU, SRM)...`}
                      style={{
                        ...inputStyle(Boolean(touched.college && errors.college)),
                        paddingRight: selectedCollege ? '40px' : '14px',
                      }}
                    />
                    {selectedCollege && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedCollege(null);
                          setCollegeQuery('');
                        }}
                        style={{
                          position: 'absolute',
                          right: 12,
                          top: '50%',
                          transform: 'translateY(-50%)',
                          background: 'none',
                          border: 'none',
                          cursor: 'pointer',
                          color: '#64748B',
                          fontSize: '14px',
                          fontWeight: 700,
                        }}
                        title="Clear selection"
                      >
                        ✕
                      </button>
                    )}
                  </div>

                  {/* Dropdown Results */}
                  {collegeDropdownOpen && (
                    <div
                      style={{
                        position: 'absolute',
                        top: '100%',
                        left: 0,
                        right: 0,
                        marginTop: 4,
                        maxHeight: '220px',
                        overflowY: 'auto',
                        background: '#FFFFFF',
                        border: '1.5px solid #0B0F19',
                        borderRadius: '8px',
                        boxShadow: '0 8px 24px rgba(11, 15, 25, 0.15)',
                        zIndex: 50,
                      }}
                    >
                      {loadingColleges && (
                        <div style={{ padding: '12px', fontSize: '13px', color: '#64748B', textAlign: 'center' }}>
                          Searching institutions…
                        </div>
                      )}
                      {!loadingColleges && collegeResults.length === 0 && (
                        <div style={{ padding: '14px', fontSize: '13px', color: '#64748B', textAlign: 'center' }}>
                          No matching college found in list.
                        </div>
                      )}
                      {!loadingColleges &&
                        collegeResults.map((item) => (
                          <div
                            key={item.id}
                            onClick={() => {
                              setSelectedCollege(item);
                              setCollegeQuery(item.name);
                              setCollegeDropdownOpen(false);
                              if (item.state) setSelectedState(item.state);
                              setErrors((prev) => ({ ...prev, college: '' }));
                            }}
                            style={{
                              padding: '10px 14px',
                              borderBottom: '1px solid #F1F5F9',
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              fontSize: '13px',
                            }}
                            onMouseEnter={(e) => (e.currentTarget.style.background = '#F8FAFC')}
                            onMouseLeave={(e) => (e.currentTarget.style.background = '#FFFFFF')}
                          >
                            <div>
                              <strong style={{ color: '#0F172A', display: 'block' }}>{item.name}</strong>
                              <span style={{ fontSize: '11.5px', color: '#64748B' }}>
                                {[item.city, item.state].filter(Boolean).join(', ')}
                              </span>
                            </div>
                            {item.state?.toLowerCase() === selectedState.toLowerCase() && (
                              <span style={{ fontSize: '10.5px', background: '#ECFDF5', color: '#059669', padding: '2px 6px', borderRadius: 4, fontWeight: 700 }}>
                                {item.state}
                              </span>
                            )}
                          </div>
                        ))}
                      <div
                        onClick={() => {
                          setIsCustomCollege(true);
                          setCollegeDropdownOpen(false);
                        }}
                        style={{
                          padding: '10px 14px',
                          background: '#FFF7ED',
                          color: '#C2410C',
                          fontWeight: 700,
                          fontSize: '12.5px',
                          cursor: 'pointer',
                          borderTop: '1px solid #FED7AA',
                        }}
                      >
                        + My college is not listed here (Add manually)
                      </div>
                    </div>
                  )}

                  <div style={{ marginTop: 6, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <button
                      type="button"
                      onClick={() => {
                        setIsCustomCollege(true);
                        setCollegeDropdownOpen(false);
                      }}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: '#FF5500',
                        fontSize: '12px',
                        fontWeight: 700,
                        cursor: 'pointer',
                        padding: 0,
                      }}
                    >
                      + Can't find your college? Type manually
                    </button>
                  </div>
                </div>
              ) : (
                <div style={{ display: 'grid', gap: 10 }}>
                  <input
                    type="text"
                    required
                    value={customCollegeName}
                    onChange={(e) => setCustomCollegeName(e.target.value)}
                    placeholder="Enter full college / university name"
                    style={inputStyle(false)}
                  />
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                    <input
                      type="text"
                      required
                      value={customCity}
                      onChange={(e) => setCustomCity(e.target.value)}
                      placeholder="Campus City (e.g. Guntur)"
                      style={inputStyle(false)}
                    />
                    <select
                      value={selectedState}
                      onChange={(e) => setSelectedState(e.target.value)}
                      style={inputStyle(false)}
                    >
                      {INDIAN_STATES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <button
                      type="button"
                      onClick={() => {
                        setIsCustomCollege(false);
                        setCustomCollegeName('');
                      }}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: '#64748B',
                        fontSize: '12px',
                        fontWeight: 700,
                        cursor: 'pointer',
                        padding: 0,
                      }}
                    >
                      ← Back to searchable college directory
                    </button>
                  </div>
                </div>
              )}
              {touched.college && errors.college && <div style={helperStyle}>⚠️ {errors.college}</div>}
            </div>

            {/* Linked List 2: Degree Program -> Year of Study */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 14 }}>
              <div>
                <label style={labelStyle}>Degree Program *</label>
                <select
                  value={selectedDegree}
                  onChange={(e) => setSelectedDegree(e.target.value)}
                  style={inputStyle(false)}
                >
                  {degreeOptions.map((deg) => (
                    <option key={deg} value={deg}>
                      {deg}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label style={labelStyle}>Year of Study (Linked to {selectedDegree.split(' ')[0]}) *</label>
                <select
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(e.target.value)}
                  style={inputStyle(false)}
                >
                  {availableYears.map((yr) => (
                    <option key={yr} value={yr}>
                      {yr}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Campus Leadership / Club Lead Role */}
            <div>
              <label style={labelStyle}>Student Club / Society / Campus Role (Optional)</label>
              <input
                type="text"
                value={campusClubRole}
                onChange={(e) => setCampusClubRole(e.target.value)}
                placeholder="e.g. IEEE Student Branch Chair, Robotics Club Lead, GDG Campus Rep"
                style={inputStyle(false)}
              />
            </div>
          </div>
        )}

        {/* ======================================================== */}
        {/* LINKED LISTS SECTION: CREATOR / INFLUENCER TRACK         */}
        {/* ======================================================== */}
        {type === 'influencer' && (
          <div
            style={{
              padding: '18px',
              background: '#F8FAFC',
              border: '1.5px solid #E2E8F0',
              borderRadius: '12px',
              display: 'grid',
              gap: 16,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ fontSize: 16 }}>📣</span>
              <h3 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '15px', fontWeight: 800, color: '#0B0F19', margin: 0 }}>
                Creator Platform &amp; Community Reach (Linked Lists)
              </h3>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 14 }}>
              {/* Linked List 3: Primary Platform */}
              <div>
                <label style={labelStyle}>Primary Platform *</label>
                <select
                  value={selectedPlatform}
                  onChange={(e) => setSelectedPlatform(e.target.value)}
                  style={inputStyle(false)}
                >
                  {creatorPlatformOptions.map((plat) => (
                    <option key={plat} value={plat}>
                      {plat}
                    </option>
                  ))}
                </select>
              </div>

              {/* Linked Audience Bracket */}
              <div>
                <label style={labelStyle}>Audience Size Bracket (Linked to {selectedPlatform.split(' ')[0]}) *</label>
                <select
                  value={selectedAudienceBracket}
                  onChange={(e) => setSelectedAudienceBracket(e.target.value)}
                  style={inputStyle(false)}
                >
                  {audienceBrackets.map((brk) => (
                    <option key={brk} value={brk}>
                      {brk}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        )}

        {/* Social Profile Handles with Regex Validation */}
        <div data-has-error={Boolean(touched.social && errors.social)}>
          <span style={labelStyle}>Social Handles / Online Profiles (At least 1 required) *</span>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 14 }}>
            <div>
              <label style={{ fontSize: '11px', color: '#64748B', display: 'block', marginBottom: 4, fontWeight: 700 }}>
                Instagram Handle
              </label>
              <input
                type="text"
                value={instagram}
                onChange={(e) => {
                  setInstagram(e.target.value);
                  if (touched.social) handleBlur('social');
                }}
                placeholder="@username"
                style={inputStyle(false)}
              />
            </div>

            <div>
              <label style={{ fontSize: '11px', color: '#64748B', display: 'block', marginBottom: 4, fontWeight: 700 }}>
                LinkedIn Profile URL
              </label>
              <input
                type="text"
                value={linkedin}
                onChange={(e) => {
                  setLinkedin(e.target.value);
                  if (touched.social) handleBlur('social');
                }}
                placeholder="linkedin.com/in/username"
                style={inputStyle(false)}
              />
            </div>

            <div>
              <label style={{ fontSize: '11px', color: '#64748B', display: 'block', marginBottom: 4, fontWeight: 700 }}>
                X / Twitter Handle
              </label>
              <input
                type="text"
                value={twitter}
                onChange={(e) => {
                  setTwitter(e.target.value);
                  if (touched.social) handleBlur('social');
                }}
                placeholder="@username"
                style={inputStyle(false)}
              />
            </div>
          </div>
          {touched.social && errors.social && <div style={helperStyle}>⚠️ {errors.social}</div>}
        </div>

        {/* Contest Rules Checkbox */}
        <div data-has-error={Boolean(touched.terms && errors.terms)}>
          <label
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: 10,
              fontSize: 13,
              lineHeight: 1.6,
              color: '#334155',
              cursor: 'pointer',
              padding: '12px 14px',
              background: '#F8FAFC',
              border: `1.5px solid ${touched.terms && errors.terms ? '#EF4444' : '#E2E8F0'}`,
              borderRadius: 8,
            }}
          >
            <input
              type="checkbox"
              required
              checked={termsAccepted}
              onChange={(e) => {
                setTermsAccepted(e.target.checked);
                if (touched.terms) {
                  const err = validateField('terms', e.target.checked);
                  setErrors((prev) => ({ ...prev, terms: err }));
                }
              }}
              style={{ marginTop: 3, accentColor: '#FF5500', flexShrink: 0 }}
            />
            <span>
              I have read, understood, and accept the official{' '}
              <a
                href="/ambassadors/rules/"
                target="_blank"
                rel="noopener noreferrer"
                style={{ color: '#FF5500', fontWeight: 700, textDecoration: 'underline' }}
              >
                Ambassador Contest Rules
              </a>
              . I understand that self-referrals are disqualified and rankings are finalized at contest cutoff.
            </span>
          </label>
          {touched.terms && errors.terms && <div style={helperStyle}>⚠️ {errors.terms}</div>}
        </div>

        {/* Global API Error */}
        {apiError && (
          <div
            role="alert"
            style={{
              padding: '12px 16px',
              background: '#FEF2F2',
              border: '1.5px solid #FCA5A5',
              borderRadius: 8,
              color: '#B91C1C',
              fontSize: 13,
              fontWeight: 600,
            }}
          >
            ⚠️ {apiError}
          </div>
        )}

        {/* Submit Button */}
        <button
          type="submit"
          disabled={submitting}
          style={{
            padding: '14px 24px',
            background: submitting ? '#94A3B8' : '#FF5500',
            color: '#FFFFFF',
            border: 'none',
            borderRadius: 8,
            fontWeight: 800,
            fontSize: 15,
            fontFamily: "'Space Grotesk', sans-serif",
            cursor: submitting ? 'not-allowed' : 'pointer',
            boxShadow: submitting ? 'none' : '3px 3px 0 #0B0F19',
            transition: 'all 0.15s ease',
          }}
        >
          {submitting ? 'Submitting Application…' : 'Submit Ambassador Application →'}
        </button>
      </form>
    </div>
  );
}
