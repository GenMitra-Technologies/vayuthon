import React, { useState, useEffect } from 'react';

interface AdminConfigPanelProps {
  apiBase: string;
  token?: string | null;
}

export default function AdminConfigPanel({ apiBase, token }: AdminConfigPanelProps) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [status, setStatus] = useState('REGISTRATION_OPEN');
  const [eventDate, setEventDate] = useState('2026-12-19');
  const [durationHours, setDurationHours] = useState(24);
  const [registrationFee, setRegistrationFee] = useState(999);
  const [spotRegistrationEnabled, setSpotRegistrationEnabled] = useState(false);
  const [spotRegistrationFee, setSpotRegistrationFee] = useState(0);
  const [spotRegistrationPaymentMode, setSpotRegistrationPaymentMode] = useState<'portal' | 'cash' | 'both'>('both');
  const [projectFeedbackEnabled, setProjectFeedbackEnabled] = useState(false);
  const [visitorPaymentRequired, setVisitorPaymentRequired] = useState(false);
  const [visitorFee, setVisitorFee] = useState(0);
  const [visitorPaymentMode, setVisitorPaymentMode] = useState<'cash' | 'upi' | 'both'>('both');
  const [venueName, setVenueName] = useState('Chalapathi University');
  const [venueAddress, setVenueAddress] = useState('AR Nagar, Mothdaka, Guntur, Andhra Pradesh');
  const [totalPrizePool, setTotalPrizePool] = useState('Announcing Soon');
  const [prizeStatus, setPrizeStatus] = useState('tba');
  const [contactPhone, setContactPhone] = useState('+91 7399994699');
  const [contactEmail, setContactEmail] = useState('vayuthon@genmitra.com');

  const getAuthToken = () => token || (typeof window !== 'undefined' ? localStorage.getItem('vayuthon_token') : null);

  useEffect(() => {
    fetchConfig();
  }, []);

  const fetchConfig = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${apiBase}/api/config`);
      if (res.ok) {
        const data = await res.json();
        const cfg = data.config || {};
        if (cfg.status) setStatus(cfg.status);
        if (cfg.eventDate) setEventDate(cfg.eventDate);
        if (cfg.durationHours) setDurationHours(cfg.durationHours);
        if (cfg.registrationFee !== undefined) setRegistrationFee(cfg.registrationFee);
        if (cfg.spotRegistrationEnabled !== undefined) setSpotRegistrationEnabled(Boolean(cfg.spotRegistrationEnabled));
        if (cfg.spotRegistrationFee !== undefined) setSpotRegistrationFee(cfg.spotRegistrationFee);
        if (['portal', 'cash', 'both'].includes(cfg.spotRegistrationPaymentMode)) setSpotRegistrationPaymentMode(cfg.spotRegistrationPaymentMode);
        if (cfg.projectFeedbackEnabled !== undefined) setProjectFeedbackEnabled(Boolean(cfg.projectFeedbackEnabled));
        if (cfg.visitorPaymentRequired !== undefined) setVisitorPaymentRequired(Boolean(cfg.visitorPaymentRequired));
        if (cfg.visitorFee !== undefined) setVisitorFee(cfg.visitorFee);
        if (['cash', 'upi', 'both'].includes(cfg.visitorPaymentMode)) setVisitorPaymentMode(cfg.visitorPaymentMode);
        if (cfg.venue?.name) setVenueName(cfg.venue.name);
        if (cfg.venue?.address) setVenueAddress(cfg.venue.address);
        if (cfg.totalPrizePool) setTotalPrizePool(cfg.totalPrizePool);
        if (cfg.prizeStatus) setPrizeStatus(cfg.prizeStatus);
        if (cfg.contact?.phone) setContactPhone(cfg.contact.phone);
        if (cfg.contact?.email) setContactEmail(cfg.contact.email);
      }
    } catch (e: any) {
      setMsg({ type: 'error', text: 'Failed to load configuration: ' + e.message });
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg(null);

    const activeToken = getAuthToken();
    if (!activeToken) {
      setMsg({ type: 'error', text: 'You must be signed in with an admin account to update configuration.' });
      setSaving(false);
      return;
    }

    try {
      const res = await fetch(`${apiBase}/api/admin/config`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${activeToken}`,
        },
        body: JSON.stringify({
          status,
          current_phase: status,
          event_date: eventDate,
          duration_hours: Number(durationHours),
          registration_fee: Number(registrationFee),
          spot_registration_enabled: spotRegistrationEnabled,
          spot_registration_fee: Number(spotRegistrationFee),
          spot_registration_payment_mode: spotRegistrationPaymentMode,
          project_feedback_enabled: projectFeedbackEnabled,
          visitor_payment_required: visitorPaymentRequired,
          visitor_fee: Number(visitorFee),
          visitor_payment_mode: visitorPaymentMode,
          venue_name: venueName,
          venue_address: venueAddress,
          total_prize_pool: totalPrizePool,
          prize_status: prizeStatus,
          contact_phone: contactPhone,
          contact_email: contactEmail,
        }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setMsg({ type: 'success', text: 'Event configuration updated successfully! Changes are live across all public pages.' });
      } else if (res.status === 401) {
        setMsg({ type: 'error', text: 'Your admin session has expired. Please sign in again.' });
      } else if (res.status === 403) {
        setMsg({ type: 'error', text: data.error || 'Access denied: this action requires an administrator account.' });
      } else {
        setMsg({ type: 'error', text: data.error || 'Failed to update configuration.' });
      }
    } catch (err: any) {
      setMsg({ type: 'error', text: err.message || 'Network error updating configuration.' });
    } finally {
      setSaving(false);
    }
  };

  const statuses = [
    { id: 'REGISTRATION_OPEN', label: '🟢 Registration Open', color: '#10B981', bg: '#ECFDF5' },
    { id: 'REGISTRATION_CLOSED', label: '🔴 Registration Closed', color: '#EF4444', bg: '#FEF2F2' },
    { id: 'DEVELOPMENT', label: '⚡ Sprint in Progress', color: '#FF5500', bg: '#FFF1EB' },
    { id: 'EVALUATION', label: '⚖️ Stage Jury Evaluation', color: '#4F46E5', bg: '#EEF2FF' },
    { id: 'FINAL_JURY', label: '🏁 Final Jury Scoring', color: '#4338CA', bg: '#EEF2FF' },
    { id: 'RESULTS_PUBLISHED', label: '🏆 Results Published', color: '#D97706', bg: '#FEF3C7' },
  ];

  if (loading) {
    return (
      <div style={{ padding: '30px', textAlign: 'center', fontFamily: "'Fira Code', monospace", fontSize: '12px', color: '#64748B' }}>
        Loading event configuration...
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {msg && (
        <div style={{
          padding: '10px 14px',
          borderRadius: '8px',
          fontSize: '12px',
          fontWeight: 600,
          background: msg.type === 'success' ? '#ECFDF5' : '#FEF2F2',
          color: msg.type === 'success' ? '#065F46' : '#991B1B',
          border: `1px solid ${msg.type === 'success' ? '#A7F3D0' : '#FECACA'}`,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}>
          <span>{msg.text}</span>
          <button type="button" onClick={() => setMsg(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', fontWeight: 800 }}>✕</button>
        </div>
      )}

      <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        {/* Status Switcher Card */}
        <div style={{ background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: '12px', padding: '16px', boxShadow: '3px 3px 0 #0B0F19' }}>
          <div style={{ fontSize: '13px', fontWeight: 800, fontFamily: "'Syne', sans-serif", marginBottom: '6px', color: '#0B0F19' }}>
            Event Operational Status
          </div>
          <div style={{ fontSize: '11.5px', color: '#64748B', marginBottom: '12px' }}>
            Controls live registration buttons, countdown timers, and builder admission across all public surfaces.
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            {statuses.map((s) => {
              const isSelected = status === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setStatus(s.id)}
                  style={{
                    padding: '8px 12px',
                    borderRadius: '6px',
                    fontSize: '11.5px',
                    fontWeight: 700,
                    cursor: 'pointer',
                    transition: 'all 0.15s ease',
                    background: isSelected ? s.color : '#FFFFFF',
                    color: isSelected ? '#FFFFFF' : '#334155',
                    border: `1.5px solid ${isSelected ? '#0B0F19' : '#CBD5E1'}`,
                    boxShadow: isSelected ? '2px 2px 0 #0B0F19' : 'none',
                  }}
                >
                  {s.label}
                </button>
              );
            })}
          </div>
        </div>

        <div style={{ background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: '12px', padding: '16px', boxShadow: '3px 3px 0 #0B0F19' }}>
          <div style={{ fontSize: '13px', fontWeight: 800, fontFamily: "'Syne', sans-serif", marginBottom: '6px' }}>Visitor entry payment</div>
          <p style={{ fontSize: '11.5px', color: '#64748B', margin: '0 0 12px' }}>Keep visitor admission fees separate from squad fees. UPI entries require a UTR at the desk.</p>
          <div style={{ display: 'flex', gap: '14px', flexWrap: 'wrap', alignItems: 'end' }}><label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', fontWeight: 700 }}><input type="checkbox" checked={visitorPaymentRequired} onChange={(event) => setVisitorPaymentRequired(event.target.checked)}/> Require visitor payment</label><label style={{ fontSize: '11px', fontWeight: 700 }}>Fee (₹)<input disabled={!visitorPaymentRequired} type="number" min="0" className="form-input" value={visitorFee} onChange={(event) => setVisitorFee(Number(event.target.value))}/></label><label style={{ fontSize: '11px', fontWeight: 700 }}>Payment mode<select disabled={!visitorPaymentRequired} className="form-input" value={visitorPaymentMode} onChange={(event) => setVisitorPaymentMode(event.target.value as 'cash' | 'upi' | 'both')}><option value="both">Cash or UPI</option><option value="cash">Cash only</option><option value="upi">UPI only</option></select></label></div>
        </div>

        <div style={{ background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: '12px', padding: '16px', boxShadow: '3px 3px 0 #0B0F19' }}>
          <div style={{ fontSize: '13px', fontWeight: 800, fontFamily: "'Syne', sans-serif", marginBottom: '6px' }}>Project feedback QR</div>
          <p style={{ fontSize: '11.5px', color: '#64748B', margin: '0 0 12px' }}>Show squad feedback QR codes only while feedback collection is open. Public feedback links return unavailable immediately when disabled.</p>
          <label style={{ display: 'flex', gap: '9px', alignItems: 'center', fontSize: '12px', fontWeight: 700, cursor: 'pointer' }}><input type="checkbox" checked={projectFeedbackEnabled} onChange={(event) => setProjectFeedbackEnabled(event.target.checked)} style={{ width: '16px', height: '16px', accentColor: '#FF5500' }}/> Enable public project feedback</label>
        </div>

        {/* Operational Parameters Grid */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '16px' }}>
          {/* Dates & Timers */}
          <div style={{ background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: '12px', padding: '16px', boxShadow: '3px 3px 0 #0B0F19' }}>
            <div style={{ fontSize: '13px', fontWeight: 800, fontFamily: "'Syne', sans-serif", marginBottom: '12px', color: '#0B0F19' }}>
              📅 Schedule & Duration
            </div>
            
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#475569', marginBottom: '4px', fontFamily: "'Fira Code', monospace" }}>
                  Event Date (YYYY-MM-DD)
                </label>
                <input
                  type="date"
                  value={eventDate}
                  onChange={(e) => setEventDate(e.target.value)}
                  style={{ width: '100%', padding: '8px 10px', fontSize: '12px', borderRadius: '6px', border: '1px solid #CBD5E1', boxSizing: 'border-box' }}
                  required
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#475569', marginBottom: '4px', fontFamily: "'Fira Code', monospace" }}>
                  Sprint Duration (Hours)
                </label>
                <input
                  type="number"
                  min="1"
                  max="72"
                  value={durationHours}
                  onChange={(e) => setDurationHours(Number(e.target.value))}
                  style={{ width: '100%', padding: '8px 10px', fontSize: '12px', borderRadius: '6px', border: '1px solid #CBD5E1', boxSizing: 'border-box' }}
                  required
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#475569', marginBottom: '4px', fontFamily: "'Fira Code', monospace" }}>
                  Squad Registration Fee (₹ INR)
                </label>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={registrationFee}
                  onChange={(e) => setRegistrationFee(Number(e.target.value))}
                  style={{ width: '100%', padding: '8px 10px', fontSize: '12px', borderRadius: '6px', border: '1px solid #CBD5E1', boxSizing: 'border-box' }}
                  required
                />
                <span style={{ fontSize: '10px', color: '#64748B', marginTop: '2px', display: 'block' }}>Charged once per team (flat ₹999)</span>
              </div>
            </div>
          </div>

          {/* Venue & Location */}
          <div style={{ background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: '12px', padding: '16px', boxShadow: '3px 3px 0 #0B0F19' }}>
            <div style={{ fontSize: '13px', fontWeight: 800, fontFamily: "'Syne', sans-serif", marginBottom: '12px', color: '#0B0F19' }}>
              📍 Venue & Host Institution
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#475569', marginBottom: '4px', fontFamily: "'Fira Code', monospace" }}>
                  Venue Name
                </label>
                <input
                  type="text"
                  value={venueName}
                  onChange={(e) => setVenueName(e.target.value)}
                  style={{ width: '100%', padding: '8px 10px', fontSize: '12px', borderRadius: '6px', border: '1px solid #CBD5E1', boxSizing: 'border-box' }}
                  required
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#475569', marginBottom: '4px', fontFamily: "'Fira Code', monospace" }}>
                  Full Campus Address
                </label>
                <textarea
                  value={venueAddress}
                  onChange={(e) => setVenueAddress(e.target.value)}
                  rows={2}
                  style={{ width: '100%', padding: '8px 10px', fontSize: '12px', borderRadius: '6px', border: '1px solid #CBD5E1', boxSizing: 'border-box', resize: 'vertical' }}
                  required
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#475569', marginBottom: '4px', fontFamily: "'Fira Code', monospace" }}>
                  Total Prize Pool Display Text
                </label>
                <input
                  type="text"
                  value={totalPrizePool}
                  onChange={(e) => setTotalPrizePool(e.target.value)}
                  style={{ width: '100%', padding: '8px 10px', fontSize: '12px', borderRadius: '6px', border: '1px solid #CBD5E1', boxSizing: 'border-box' }}
                  required
                />
              </div>
            </div>
          </div>
        </div>

        <div style={{ background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: '12px', padding: '16px', boxShadow: '3px 3px 0 #0B0F19' }}>
          <div style={{ fontSize: '13px', fontWeight: 800, fontFamily: "'Syne', sans-serif", marginBottom: '6px', color: '#0B0F19' }}>
            On-site spot registration
          </div>
          <p style={{ fontSize: '11.5px', color: '#64748B', margin: '0 0 14px', lineHeight: 1.5 }}>
            Lets assigned onboarders register walk-in squads even after public registration has closed. This fee is separate from the public squad fee and is charged once per squad.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px', alignItems: 'end' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '9px', fontSize: '12px', fontWeight: 700, color: '#334155', cursor: 'pointer', minHeight: '36px' }}>
              <input
                type="checkbox"
                checked={spotRegistrationEnabled}
                onChange={(event) => setSpotRegistrationEnabled(event.target.checked)}
                style={{ width: '16px', height: '16px', accentColor: '#FF5500' }}
              />
              Enable on-site registration
            </label>
            <div style={{ width: 'min(220px, 100%)' }}>
              <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#475569', marginBottom: '4px', fontFamily: "'Fira Code', monospace" }}>
                On-site fee (₹ INR / squad)
              </label>
              <input
                type="number"
                min="0"
                step="1"
                disabled={!spotRegistrationEnabled}
                value={spotRegistrationFee}
                onChange={(event) => setSpotRegistrationFee(Number(event.target.value))}
                style={{ width: '100%', padding: '8px 10px', fontSize: '12px', borderRadius: '6px', border: '1px solid #CBD5E1', boxSizing: 'border-box', background: spotRegistrationEnabled ? '#FFFFFF' : '#F1F5F9' }}
              />
            </div>
            <div style={{ width: 'min(260px, 100%)' }}>
              <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#475569', marginBottom: '4px', fontFamily: "'Fira Code', monospace" }}>
                Allowed payment method
              </label>
              <select disabled={!spotRegistrationEnabled} value={spotRegistrationPaymentMode} onChange={(event) => setSpotRegistrationPaymentMode(event.target.value as 'portal' | 'cash' | 'both')} style={{ width: '100%', padding: '8px 10px', fontSize: '12px', borderRadius: '6px', border: '1px solid #CBD5E1', background: spotRegistrationEnabled ? '#FFFFFF' : '#F1F5F9' }}>
                <option value="both">Portal or cash to onboarder</option>
                <option value="portal">Portal payment only</option>
                <option value="cash">Cash to onboarder only</option>
              </select>
            </div>
          </div>
        </div>

        {/* Action Button */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', paddingTop: '8px' }}>
          <button
            type="submit"
            disabled={saving}
            style={{
              background: '#0B0F19',
              color: '#FFFFFF',
              padding: '10px 24px',
              borderRadius: '8px',
              fontFamily: "'Syne', sans-serif",
              fontSize: '12.5px',
              fontWeight: 800,
              cursor: saving ? 'not-allowed' : 'pointer',
              border: '1px solid #0B0F19',
              boxShadow: '2px 2px 0 #FF5500',
              opacity: saving ? 0.7 : 1,
            }}
          >
            {saving ? 'Saving...' : '💾 Save & Publish Configuration'}
          </button>
        </div>
      </form>
    </div>
  );
}
