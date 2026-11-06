import { registrationLimitError, capacityMessage, capacityPercentFilled, type RegistrationCapacity } from '../../../../../../shared/registration-capacity';
import React, { useState, useEffect } from 'react';

interface AdminConfigPanelProps {
  apiBase: string;
  token?: string | null;
}

const toIstDateTimeLocal = (value?: string | null) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(date).reduce<Record<string, string>>((result, part) => {
    if (part.type !== 'literal') result[part.type] = part.value;
    return result;
  }, {});
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
};

export default function AdminConfigPanel({ apiBase, token }: AdminConfigPanelProps) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [capacityLoaded, setCapacityLoaded] = useState(false);
  const [squadLimit, setSquadLimit] = useState('');
  const [capacity, setCapacity] = useState<RegistrationCapacity | null>(null);

  // Abandoned registrations, waitlist & urgency signals
  const [abandonedRemindersEnabled, setAbandonedRemindersEnabled] = useState(true);
  const [reminderInterval1Hours, setReminderInterval1Hours] = useState(1);
  const [reminderInterval2Hours, setReminderInterval2Hours] = useState(24);
  const [reminderInterval3Hours, setReminderInterval3Hours] = useState(72);
  const [lowCapacityThreshold, setLowCapacityThreshold] = useState(10);
  const [dailyCap, setDailyCap] = useState(100);
  const [completingPaymentSignalEnabled, setCompletingPaymentSignalEnabled] = useState(false);

  // Unpaid registrations, waitlist & feedback
  const [unpaidList, setUnpaidList] = useState<any[]>([]);
  const [waitlistList, setWaitlistList] = useState<any[]>([]);
  const [feedbackSummary, setFeedbackSummary] = useState<any>(null);
  const [counts, setCounts] = useState<{ confirmed: number; unpaid: number; waitlisted: number; percentFilled?: number } | null>(null);
  const [sendingReminderId, setSendingReminderId] = useState<string | null>(null);
  const [includingExisting, setIncludingExisting] = useState(false);

  const [status, setStatus] = useState('REGISTRATION_OPEN');
  const [eventDate, setEventDate] = useState('2026-12-19');
  const [durationHours, setDurationHours] = useState(24);
  const [registrationOpenAt, setRegistrationOpenAt] = useState('');
  const [registrationCloseAt, setRegistrationCloseAt] = useState('');
  const [registrationFee, setRegistrationFee] = useState(999);
  const [projectFeedbackEnabled, setProjectFeedbackEnabled] = useState(false);
  const [venueName, setVenueName] = useState('Chalapathi University');
  const [venueAddress, setVenueAddress] = useState('Chalapathi University Campus, AR Nagar, Mothadaka, Guntur - 522016, Andhra Pradesh');
  const [venueZone, setVenueZone] = useState('Innovation Hall & Ground Floor Labs');
  const [wifiSsid, setWifiSsid] = useState('Chalapathi-Vayuthon-5G');
  const [wifiPassword, setWifiPassword] = useState('innovate@vayu2026');
  const [totalPrizePool, setTotalPrizePool] = useState('Announcing Soon');
  const [prizeStatus, setPrizeStatus] = useState('tba');
  const [contactPhone, setContactPhone] = useState('+91 7399994699');
  const [contactEmail, setContactEmail] = useState('vayuthon@genmitra.com');
  const [liveStreamUrl, setLiveStreamUrl] = useState('');
  const [liveStreamTitle, setLiveStreamTitle] = useState('VAYUTHON 2026 Grand Finale & Main Dais Live Stream');
  const [liveStreamStatus, setLiveStreamStatus] = useState('standby');
  const [liveStreamDescription, setLiveStreamDescription] = useState('Official multi-camera live broadcast from the Innovation Hall and Main Auditorium Dais.');

  type ConfigTab = 'status' | 'capacity' | 'schedule' | 'venue' | 'broadcast';
  const [activeTab, setActiveTab] = useState<ConfigTab>('status');

  const getAuthToken = () => token || (typeof window !== 'undefined' ? localStorage.getItem('vayuthon_token') : null);

  useEffect(() => {
    fetchConfig();
    fetchUnpaidRegistrations();

    if (typeof window !== 'undefined') {
      const hash = window.location.hash.replace('#', '');
      if (['status', 'capacity', 'schedule', 'venue', 'broadcast'].includes(hash)) {
        setActiveTab(hash as ConfigTab);
      }
    }
  }, []);

  const handleTabChange = (tabId: ConfigTab) => {
    setActiveTab(tabId);
    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', `#${tabId}`);
    }
  };

  const configTabs: { id: ConfigTab; label: string; count?: number; badge?: string }[] = [
    { id: 'status', label: '⚙️ Status & Window' },
    { id: 'capacity', label: '👥 Capacity & Follow-up', count: unpaidList.length > 0 ? unpaidList.length : undefined },
    { id: 'schedule', label: '📅 Schedule & Fees' },
    { id: 'venue', label: '📍 Venue & Wi-Fi' },
    { id: 'broadcast', label: '🔴 Live Broadcast', badge: liveStreamStatus === 'live' ? 'LIVE' : liveStreamStatus === 'standby' ? 'STANDBY' : undefined },
  ];

  const handleTabKeyDown = (e: React.KeyboardEvent, index: number) => {
    let next = index;
    if (e.key === 'ArrowRight') next = (index + 1) % configTabs.length;
    else if (e.key === 'ArrowLeft') next = (index + configTabs.length - 1) % configTabs.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = configTabs.length - 1;
    else return;
    e.preventDefault();
    handleTabChange(configTabs[next].id);
    document.getElementById(`config-tab-${configTabs[next].id}`)?.focus();
  };

  const fetchUnpaidRegistrations = async () => {
    const activeToken = getAuthToken();
    if (!activeToken) return;
    try {
      const res = await fetch(`${apiBase}/api/admin/unpaid-registrations`, {
        headers: { Authorization: `Bearer ${activeToken}` },
      });
      if (res.ok) {
        const data = await res.json();
        setUnpaidList(data.unpaid || []);
        setWaitlistList(data.waitlist || []);
        setFeedbackSummary(data.feedbackSummary || null);
        setCounts(data.counts || null);
      }
    } catch {}
  };

  const handleSendReminder = async (teamId: string) => {
    const activeToken = getAuthToken();
    if (!activeToken) return;
    setSendingReminderId(teamId);
    try {
      const res = await fetch(`${apiBase}/api/admin/unpaid-registrations/${teamId}/remind`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${activeToken}` },
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setMsg({ type: 'success', text: 'Reminder email sent successfully.' });
        await fetchUnpaidRegistrations();
      } else {
        setMsg({ type: 'error', text: data.error || 'Failed to send reminder.' });
      }
    } catch (err: any) {
      setMsg({ type: 'error', text: err.message || 'Network error sending reminder.' });
    } finally {
      setSendingReminderId(null);
    }
  };

  const handleIncludeExistingUnpaid = async () => {
    if (!confirm('Include all existing unpaid squads in the automated reminder sequence?')) return;
    const activeToken = getAuthToken();
    if (!activeToken) return;
    setIncludingExisting(true);
    try {
      const res = await fetch(`${apiBase}/api/admin/reminders/include-existing`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${activeToken}` },
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setMsg({ type: 'success', text: `Success: ${data.message} (${data.includedSquadsCount} squads eligible)` });
        await fetchUnpaidRegistrations();
        await fetchConfig();
      } else {
        setMsg({ type: 'error', text: data.error || 'Failed to include existing squads.' });
      }
    } catch (err: any) {
      setMsg({ type: 'error', text: err.message || 'Error including existing squads.' });
    } finally {
      setIncludingExisting(false);
    }
  };

  const fetchConfig = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${apiBase}/api/config`);
      if (res.ok) {
        const data = await res.json();
        const cfg = data.config || {};
        setCapacityLoaded(Boolean(data.success && cfg.registrationCapacity));
        setCapacity(cfg.registrationCapacity || null);
        setSquadLimit(cfg.registrationCapacity?.limit == null ? '' : String(cfg.registrationCapacity.limit));
        if (cfg.status) setStatus(cfg.status);
        if (cfg.eventDate) setEventDate(cfg.eventDate);
        if (cfg.durationHours) setDurationHours(cfg.durationHours);
        setRegistrationOpenAt(toIstDateTimeLocal(cfg.registrationOpenAt));
        setRegistrationCloseAt(toIstDateTimeLocal(cfg.registrationCloseAt));
        if (cfg.registrationFee !== undefined) setRegistrationFee(cfg.registrationFee);
        if (cfg.projectFeedbackEnabled !== undefined) setProjectFeedbackEnabled(Boolean(cfg.projectFeedbackEnabled));
        if (cfg.venue?.name) setVenueName(cfg.venue.name);
        if (cfg.venue?.address) setVenueAddress(cfg.venue.address);
        if (cfg.venue?.zone) setVenueZone(cfg.venue.zone);
        if (cfg.wifi?.ssid) setWifiSsid(cfg.wifi.ssid);
        if (cfg.wifi?.password) setWifiPassword(cfg.wifi.password);
        if (cfg.totalPrizePool) setTotalPrizePool(cfg.totalPrizePool);
        if (cfg.prizeStatus) setPrizeStatus(cfg.prizeStatus);
        if (cfg.contact?.phone) setContactPhone(cfg.contact.phone);
        if (cfg.contact?.email) setContactEmail(cfg.contact.email);
        if (cfg.liveStreamUrl !== undefined) setLiveStreamUrl(cfg.liveStreamUrl);
        else if (cfg.live_stream_url !== undefined) setLiveStreamUrl(cfg.live_stream_url);
        if (cfg.liveStreamTitle !== undefined) setLiveStreamTitle(cfg.liveStreamTitle);
        else if (cfg.live_stream_title !== undefined) setLiveStreamTitle(cfg.live_stream_title);
        if (cfg.liveStreamStatus !== undefined) setLiveStreamStatus(cfg.liveStreamStatus);
        else if (cfg.live_stream_status !== undefined) setLiveStreamStatus(cfg.live_stream_status);
        if (cfg.liveStreamDescription !== undefined) setLiveStreamDescription(cfg.liveStreamDescription);
        else if (cfg.live_stream_description !== undefined) setLiveStreamDescription(cfg.live_stream_description);
        if (cfg.abandonedRemindersEnabled !== undefined) setAbandonedRemindersEnabled(Boolean(cfg.abandonedRemindersEnabled));
        if (cfg.abandoned_reminders_enabled !== undefined) setAbandonedRemindersEnabled(Boolean(cfg.abandoned_reminders_enabled));
        const remCfg = cfg.abandonedRemindersConfig || cfg.abandoned_reminders_config;
        if (remCfg?.intervals_hours?.[0] !== undefined) setReminderInterval1Hours(remCfg.intervals_hours[0]);
        if (remCfg?.intervals_hours?.[1] !== undefined) setReminderInterval2Hours(remCfg.intervals_hours[1]);
        if (remCfg?.intervals_hours?.[2] !== undefined) setReminderInterval3Hours(remCfg.intervals_hours[2]);
        if (remCfg?.low_capacity_threshold !== undefined) setLowCapacityThreshold(remCfg.low_capacity_threshold);
        if (remCfg?.daily_cap !== undefined) setDailyCap(remCfg.daily_cap);
        if (cfg.completingPaymentSignalEnabled !== undefined) setCompletingPaymentSignalEnabled(Boolean(cfg.completingPaymentSignalEnabled));
        else if (cfg.completing_payment_signal_enabled !== undefined) setCompletingPaymentSignalEnabled(Boolean(cfg.completing_payment_signal_enabled));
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

    if (registrationOpenAt && registrationCloseAt && new Date(registrationCloseAt).getTime() <= new Date(registrationOpenAt).getTime()) {
      setMsg({ type: 'error', text: 'Registration closing time must be after the opening time.' });
      setSaving(false);
      return;
    }

    if (!capacityLoaded) { setMsg({ type: 'error', text: 'Unable to load the registration limit. Reload settings before saving.' }); setSaving(false); return; }
    const limitError = registrationLimitError(squadLimit.trim() === '' ? null : Number(squadLimit));
    if (limitError) { setMsg({ type: 'error', text: limitError }); setSaving(false); return; }

    try {
      const res = await fetch(`${apiBase}/api/admin/config`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${activeToken}`,
        },
        body: JSON.stringify({
          squad_registration_limit: squadLimit.trim() === '' ? null : Number(squadLimit),
          abandoned_reminders_enabled: abandonedRemindersEnabled,
          abandoned_reminders_config: {
            intervals_hours: [Number(reminderInterval1Hours), Number(reminderInterval2Hours), Number(reminderInterval3Hours)],
            low_capacity_threshold: Number(lowCapacityThreshold),
            daily_cap: Number(dailyCap),
          },
          completing_payment_signal_enabled: completingPaymentSignalEnabled,
          status,
          current_phase: status,
          event_date: eventDate,
          duration_hours: Number(durationHours),
          registration_open_at: registrationOpenAt || null,
          registration_close_at: registrationCloseAt || null,
          registration_fee: Number(registrationFee),
          project_feedback_enabled: projectFeedbackEnabled,
          venue_name: venueName,
          venue_address: venueAddress,
          venue_zone: venueZone,
          wifi_ssid: wifiSsid,
          wifi_password: wifiPassword,
          total_prize_pool: totalPrizePool,
          prize_status: prizeStatus,
          contact_phone: contactPhone,
          contact_email: contactEmail,
          live_stream_url: liveStreamUrl.trim(),
          live_stream_title: liveStreamTitle.trim(),
          live_stream_status: liveStreamStatus,
          live_stream_description: liveStreamDescription.trim(),
        }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        await fetchConfig();
        await fetchUnpaidRegistrations();
        setMsg({ type: 'success', text: 'Event configuration updated successfully.' });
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
    {
      id: 'REGISTRATION_OPEN',
      label: '🟢 Registration Open',
      desc: 'Public registrations are open. Builders can register squads and complete checkout.',
      color: '#10B981',
      bg: '#ECFDF5',
    },
    {
      id: 'REGISTRATION_CLOSED',
      label: '🔴 Registration Closed',
      desc: 'Public registration is closed. On-site staff can still process spot registrations if authorized.',
      color: '#EF4444',
      bg: '#FEF2F2',
    },
    {
      id: 'DEVELOPMENT',
      label: '⚡ Sprint in Progress',
      desc: 'Hacking sprint is active. Squads work on prototypes, request mentor help, and submit deliverables.',
      color: '#FF5500',
      bg: '#FFF1EB',
    },
    {
      id: 'EVALUATION',
      label: '⚖️ Table Evaluation',
      desc: 'Table evaluations are live! Judges visit squad tables directly with 5-minute timers and 100-mark rubrics.',
      color: '#4F46E5',
      bg: '#EEF2FF',
    },
    {
      id: 'FINAL_JURY',
      label: '🏁 Final Deliberation & Scoring',
      desc: 'Final round active. Top contenders are reviewed and lead judges cast deliberation consensus votes.',
      color: '#4338CA',
      bg: '#EEF2FF',
    },
    {
      id: 'RESULTS_PUBLISHED',
      label: '🏆 Results Published',
      desc: 'Official winners are live on podium! Certificate generation and judge feedback release are available.',
      color: '#D97706',
      bg: '#FEF3C7',
    },
  ];

  if (loading) {
    return (
      <div style={{ padding: '30px', textAlign: 'center', fontFamily: "'JetBrains Mono', monospace", fontSize: '12px', color: '#64748B' }}>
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
        {/* Top Header & Quick Action */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '4px' }}>
          <div>
            <div style={{ fontSize: '15px', fontWeight: 800, fontFamily: "'Space Grotesk', sans-serif", color: '#0B0F19' }}>
              Event Settings & Controls
            </div>
            <div style={{ fontSize: '12px', color: '#64748B' }}>
              Update lifecycle state, squad capacities, automated reminders, schedule, and venue logistics.
            </div>
          </div>
          <button
            type="submit"
            disabled={saving}
            style={{
              background: '#0B0F19',
              color: '#FFFFFF',
              padding: '8px 18px',
              borderRadius: '6px',
              fontSize: '12.5px',
              fontWeight: 700,
              cursor: saving ? 'not-allowed' : 'pointer',
              border: '1.5px solid #0B0F19',
              boxShadow: '2px 2px 0 #FF5500',
              opacity: saving ? 0.7 : 1,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
            }}
          >
            <span>💾</span>
            <span>{saving ? 'Saving...' : 'Save Configuration'}</span>
          </button>
        </div>

        {/* Sub-tab navigation matching other admin panels */}
        <div
          className="dashboard-tab-row admin-config-tabs"
          role="tablist"
          aria-label="Event Configuration Sections"
          style={{
            marginBottom: '20px',
            borderBottom: '1px solid #E2E8F0',
            paddingBottom: '12px',
          }}
        >
          {configTabs.map((tab, index) => {
            const isSelected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                id={`config-tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={isSelected}
                aria-controls={`config-panel-${tab.id}`}
                tabIndex={isSelected ? 0 : -1}
                onClick={() => handleTabChange(tab.id)}
                onKeyDown={(e) => handleTabKeyDown(e, index)}
                style={{
                  padding: '8px 16px',
                  fontSize: '13px',
                  fontWeight: 700,
                  borderRadius: '6px',
                  border: isSelected ? '1.5px solid #0B0F19' : '1px solid #CBD5E1',
                  background: isSelected ? '#0B0F19' : '#FFFFFF',
                  color: isSelected ? '#FFFFFF' : '#334155',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                <span>{tab.label}</span>
                {tab.count !== undefined && (
                  <span
                    style={{
                      fontSize: '11px',
                      padding: '1px 6px',
                      borderRadius: '9999px',
                      background: isSelected ? '#FF5500' : '#F1F5F9',
                      color: isSelected ? '#FFFFFF' : '#475569',
                      fontWeight: 800,
                      fontFamily: "'JetBrains Mono', monospace",
                    }}
                  >
                    {tab.count}
                  </span>
                )}
                {tab.badge && (
                  <span
                    style={{
                      fontSize: '10px',
                      padding: '1px 6px',
                      borderRadius: '4px',
                      background: isSelected ? '#FF5500' : '#FEE2E2',
                      color: isSelected ? '#FFFFFF' : '#DC2626',
                      fontWeight: 800,
                      fontFamily: "'JetBrains Mono', monospace",
                    }}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Tab 1: Status & Registration Window */}
        {activeTab === 'status' && (
          <div id="config-panel-status" role="tabpanel" aria-labelledby="config-tab-status" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {/* Status Switcher Card */}
            <div style={{ background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: '12px', padding: '16px', boxShadow: '3px 3px 0 #0B0F19' }}>
              <div style={{ fontSize: '13px', fontWeight: 800, fontFamily: "'Space Grotesk', sans-serif", marginBottom: '6px', color: '#0B0F19' }}>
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

              {/* Active status description helper */}
              {(() => {
                const current = statuses.find((s) => s.id === status);
                if (!current) return null;
                return (
                  <div style={{
                    marginTop: '12px',
                    padding: '10px 14px',
                    borderRadius: '8px',
                    background: current.bg,
                    border: `1px solid ${current.color}40`,
                    fontSize: '12px',
                    color: '#1E293B',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                  }}>
                    <span style={{ fontWeight: 800, color: current.color }}>Current behavior:</span>
                    <span>{current.desc}</span>
                  </div>
                );
              })()}
            </div>

            <div style={{ background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: '12px', padding: '16px', boxShadow: '3px 3px 0 #0B0F19' }}>
              <div style={{ fontSize: '13px', fontWeight: 800, fontFamily: "'Space Grotesk', sans-serif", marginBottom: '6px', color: '#0B0F19' }}>
                Registration window
              </div>
              <p style={{ fontSize: '11.5px', color: '#64748B', margin: '0 0 12px', lineHeight: 1.5 }}>
                Set dates in IST. The public countdown runs only after registration is open and has a future closing time. Leave either field blank when that date is not confirmed.
              </p>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#475569', marginBottom: '4px', fontFamily: "'JetBrains Mono', monospace" }}>
                    Registration opens (IST)
                  </label>
                  <input
                    type="datetime-local"
                    value={registrationOpenAt}
                    onChange={(event) => setRegistrationOpenAt(event.target.value)}
                    style={{ width: '100%', padding: '8px 10px', fontSize: '12px', borderRadius: '6px', border: '1px solid #CBD5E1', boxSizing: 'border-box' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#475569', marginBottom: '4px', fontFamily: "'JetBrains Mono', monospace" }}>
                    Registration closes (IST)
                  </label>
                  <input
                    type="datetime-local"
                    value={registrationCloseAt}
                    onChange={(event) => setRegistrationCloseAt(event.target.value)}
                    style={{ width: '100%', padding: '8px 10px', fontSize: '12px', borderRadius: '6px', border: '1px solid #CBD5E1', boxSizing: 'border-box' }}
                  />
                </div>
              </div>
            </div>

            <div style={{ background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: '12px', padding: '16px', boxShadow: '3px 3px 0 #0B0F19' }}>
              <div style={{ fontSize: '13px', fontWeight: 800, fontFamily: "'Space Grotesk', sans-serif", marginBottom: '6px' }}>Project feedback QR</div>
              <p style={{ fontSize: '11.5px', color: '#64748B', margin: '0 0 12px' }}>Show squad feedback QR codes only while feedback collection is open. Public feedback links return unavailable immediately when disabled.</p>
              <label style={{ display: 'flex', gap: '9px', alignItems: 'center', fontSize: '12px', fontWeight: 700, cursor: 'pointer' }}><input type="checkbox" checked={projectFeedbackEnabled} onChange={(event) => setProjectFeedbackEnabled(event.target.checked)} style={{ width: '16px', height: '16px', accentColor: '#FF5500' }}/> Enable public project feedback</label>
            </div>
          </div>
        )}

        {/* Tab 2: Capacity & Abandoned Registrations */}
        {activeTab === 'capacity' && (
          <div id="config-panel-capacity" role="tabpanel" aria-labelledby="config-tab-capacity" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div style={{ background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: '12px', padding: '16px', boxShadow: '3px 3px 0 #0B0F19' }}>
              <h3 style={{ fontSize: '13px', margin: '0 0 6px', color: '#0B0F19' }}>Squad registration limit & Milestones</h3>
              <p style={{ fontSize: '11.5px', color: '#64748B', lineHeight: 1.5, margin: '0 0 12px' }}>
                Registration closes when this many squads are confirmed. Pending payments do not count. Payments already in progress remain valid and may take the final count above the limit. Lowering the limit does not remove existing squads. Leave blank for no limit.
              </p>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#475569' }}>
                Maximum confirmed squads
                <input type="number" min="1" max="2147483647" step="1" placeholder="e.g. 150" value={squadLimit}
                  onChange={event => setSquadLimit(event.target.value)}
                  style={{ display: 'block', width: '100%', maxWidth: '280px', marginTop: '5px', padding: '9px 10px', border: '1px solid #CBD5E1', borderRadius: '6px', boxSizing: 'border-box' }} />
              </label>
              {capacity?.limit != null && (
                <div style={{ marginTop: '14px', padding: '12px', background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '8px' }}>
                  <p style={{ fontSize: '12px', margin: '0 0 8px', fontWeight: 700, color: capacity.full ? '#991B1B' : '#0B0F19' }}>{capacityMessage(capacity)}</p>
                  
                  {/* Milestone support */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginTop: '6px' }}>
                    <span style={{ fontSize: '11px', fontWeight: 800, fontFamily: "'JetBrains Mono', monospace", color: '#475569' }}>
                      MILESTONE PROGRESS:
                    </span>
                    <span style={{ fontSize: '12px', fontWeight: 800, color: '#4338CA', background: '#EEF2FF', padding: '2px 8px', borderRadius: '4px' }}>
                      {capacityPercentFilled(capacity) ?? 0}% FILLED ({capacity.confirmed} / {capacity.limit} squads)
                    </span>
                    <span style={{ fontSize: '11px', padding: '2px 6px', borderRadius: '4px', background: capacity.confirmed >= capacity.limit * 0.5 ? '#ECFDF5' : '#F1F5F9', color: capacity.confirmed >= capacity.limit * 0.5 ? '#065F46' : '#64748B', fontWeight: 700 }}>
                      50% {capacity.confirmed >= capacity.limit * 0.5 ? '✓' : 'Pending'}
                    </span>
                    <span style={{ fontSize: '11px', padding: '2px 6px', borderRadius: '4px', background: capacity.confirmed >= capacity.limit * 0.8 ? '#ECFDF5' : '#F1F5F9', color: capacity.confirmed >= capacity.limit * 0.8 ? '#065F46' : '#64748B', fontWeight: 700 }}>
                      80% {capacity.confirmed >= capacity.limit * 0.8 ? '✓' : 'Pending'}
                    </span>
                    <span style={{ fontSize: '11px', padding: '2px 6px', borderRadius: '4px', background: capacity.full ? '#FEE2E2' : '#F1F5F9', color: capacity.full ? '#DC2626' : '#64748B', fontWeight: 700 }}>
                      100% {capacity.full ? 'FULL ✓' : 'Pending'}
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Urgency Signals & Abandoned Registration Follow-up */}
            <div style={{ background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: '12px', padding: '16px', boxShadow: '3px 3px 0 #0B0F19' }}>
              <div style={{ fontSize: '13px', fontWeight: 800, fontFamily: "'Space Grotesk', sans-serif", marginBottom: '6px', color: '#0B0F19' }}>
                ⚡ Urgency Signals & Abandoned Registration Follow-up
              </div>
              <p style={{ fontSize: '11.5px', color: '#64748B', margin: '0 0 14px', lineHeight: 1.5 }}>
                Configure live checkout urgency signals and automated email sequences for unpaid registrations. Reminders stop immediately once payment is confirmed. Max 4 emails per user.
              </p>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <label style={{ display: 'flex', gap: '9px', alignItems: 'center', fontSize: '12px', fontWeight: 700, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={completingPaymentSignalEnabled}
                    onChange={(e) => setCompletingPaymentSignalEnabled(e.target.checked)}
                    style={{ width: '16px', height: '16px', accentColor: '#FF5500' }}
                  />
                  Show “N squads completing payment right now” signal (checkouts started in last 15 min, display-only)
                </label>

                <label style={{ display: 'flex', gap: '9px', alignItems: 'center', fontSize: '12px', fontWeight: 700, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={abandonedRemindersEnabled}
                    onChange={(e) => setAbandonedRemindersEnabled(e.target.checked)}
                    style={{ width: '16px', height: '16px', accentColor: '#FF5500' }}
                  />
                  Enable automated abandoned registration reminder email sequence (max 4 emails per user)
                </label>

                {abandonedRemindersEnabled && (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '10px', padding: '12px', background: '#F8FAFC', borderRadius: '8px', border: '1px solid #E2E8F0' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '10.5px', fontWeight: 700, color: '#475569', marginBottom: '3px', fontFamily: "'JetBrains Mono', monospace" }}>
                        Email 1 Delay (Hours)
                      </label>
                      <input
                        type="number"
                        min="1"
                        max="48"
                        value={reminderInterval1Hours}
                        onChange={(e) => setReminderInterval1Hours(Number(e.target.value))}
                        style={{ width: '100%', padding: '6px 8px', fontSize: '12px', borderRadius: '6px', border: '1px solid #CBD5E1', boxSizing: 'border-box' }}
                      />
                      <span style={{ fontSize: '10px', color: '#64748B' }}>Default: 1h</span>
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '10.5px', fontWeight: 700, color: '#475569', marginBottom: '3px', fontFamily: "'JetBrains Mono', monospace" }}>
                        Email 2 Delay (Hours)
                      </label>
                      <input
                        type="number"
                        min="1"
                        max="96"
                        value={reminderInterval2Hours}
                        onChange={(e) => setReminderInterval2Hours(Number(e.target.value))}
                        style={{ width: '100%', padding: '6px 8px', fontSize: '12px', borderRadius: '6px', border: '1px solid #CBD5E1', boxSizing: 'border-box' }}
                      />
                      <span style={{ fontSize: '10px', color: '#64748B' }}>Default: 24h</span>
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '10.5px', fontWeight: 700, color: '#475569', marginBottom: '3px', fontFamily: "'JetBrains Mono', monospace" }}>
                        Email 3 Delay (Hours)
                      </label>
                      <input
                        type="number"
                        min="1"
                        max="168"
                        value={reminderInterval3Hours}
                        onChange={(e) => setReminderInterval3Hours(Number(e.target.value))}
                        style={{ width: '100%', padding: '6px 8px', fontSize: '12px', borderRadius: '6px', border: '1px solid #CBD5E1', boxSizing: 'border-box' }}
                      />
                      <span style={{ fontSize: '10px', color: '#64748B' }}>Default: 72h (3d)</span>
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '10.5px', fontWeight: 700, color: '#475569', marginBottom: '3px', fontFamily: "'JetBrains Mono', monospace" }}>
                        Low Capacity Threshold
                      </label>
                      <input
                        type="number"
                        min="1"
                        max="100"
                        value={lowCapacityThreshold}
                        onChange={(e) => setLowCapacityThreshold(Number(e.target.value))}
                        style={{ width: '100%', padding: '6px 8px', fontSize: '12px', borderRadius: '6px', border: '1px solid #CBD5E1', boxSizing: 'border-box' }}
                      />
                      <span style={{ fontSize: '10px', color: '#64748B' }}>Places left trigger</span>
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '10.5px', fontWeight: 700, color: '#475569', marginBottom: '3px', fontFamily: "'JetBrains Mono', monospace" }}>
                        Daily Reminder Cap
                      </label>
                      <input
                        type="number"
                        min="1"
                        max="1000"
                        value={dailyCap}
                        onChange={(e) => setDailyCap(Number(e.target.value))}
                        style={{ width: '100%', padding: '6px 8px', fontSize: '12px', borderRadius: '6px', border: '1px solid #CBD5E1', boxSizing: 'border-box' }}
                      />
                      <span style={{ fontSize: '10px', color: '#64748B' }}>Max emails/day</span>
                    </div>
                    <div style={{ gridColumn: '1 / -1', marginTop: '6px', paddingTop: '10px', borderTop: '1px dashed #CBD5E1', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                      <span style={{ fontSize: '11px', color: '#64748B' }}>
                        Include squads that registered before reminders were enabled:
                      </span>
                      <button
                        type="button"
                        onClick={handleIncludeExistingUnpaid}
                        disabled={includingExisting}
                        style={{
                          padding: '6px 12px',
                          fontSize: '11px',
                          fontWeight: 700,
                          background: '#0B0F19',
                          color: '#FFFFFF',
                          border: 'none',
                          borderRadius: '6px',
                          cursor: includingExisting ? 'not-allowed' : 'pointer',
                        }}
                      >
                        {includingExisting ? 'Including...' : 'Include Existing Unpaid Squads'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Live Registration & Funnel Metrics Overview */}
            <div style={{ background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: '12px', padding: '16px', boxShadow: '3px 3px 0 #0B0F19' }}>
              <div style={{ fontSize: '13px', fontWeight: 800, fontFamily: "'Space Grotesk', sans-serif", marginBottom: '12px', color: '#0B0F19' }}>
                📊 Registration Funnel & Counts
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '10px' }}>
                <div style={{ padding: '12px', background: '#ECFDF5', border: '1px solid #A7F3D0', borderRadius: '8px', textAlign: 'center' }}>
                  <div style={{ fontSize: '11px', fontWeight: 700, color: '#065F46' }}>CONFIRMED</div>
                  <div style={{ fontSize: '24px', fontWeight: 800, color: '#065F46' }}>{counts?.confirmed ?? capacity?.confirmed ?? 0}</div>
                </div>
                <div style={{ padding: '12px', background: '#FFF7ED', border: '1px solid #FED7AA', borderRadius: '8px', textAlign: 'center' }}>
                  <div style={{ fontSize: '11px', fontWeight: 700, color: '#9A3412' }}>UNPAID / PENDING</div>
                  <div style={{ fontSize: '24px', fontWeight: 800, color: '#9A3412' }}>{counts?.unpaid ?? unpaidList.length}</div>
                </div>
                <div style={{ padding: '12px', background: '#EFF6FF', border: '1px solid #BFDBFE', borderRadius: '8px', textAlign: 'center' }}>
                  <div style={{ fontSize: '11px', fontWeight: 700, color: '#1E40AF' }}>WAITLISTED</div>
                  <div style={{ fontSize: '24px', fontWeight: 800, color: '#1E40AF' }}>{counts?.waitlisted ?? waitlistList.length}</div>
                </div>
              </div>

              {/* Abandonment Feedback Summary */}
              {feedbackSummary && feedbackSummary.total > 0 && (
                <div style={{ marginTop: '16px', padding: '12px', background: '#F8FAFC', border: '1px solid #CBD5E1', borderRadius: '8px' }}>
                  <div style={{ fontSize: '11.5px', fontWeight: 800, color: '#334155', marginBottom: '8px', fontFamily: "'JetBrains Mono', monospace" }}>
                    ABANDONMENT FEEDBACK SUMMARY ({feedbackSummary.total} responses)
                  </div>
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    <span style={{ fontSize: '11.5px', padding: '4px 8px', background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: '4px' }}>
                      💰 Price: <strong>{feedbackSummary.price}</strong>
                    </span>
                    <span style={{ fontSize: '11.5px', padding: '4px 8px', background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: '4px' }}>
                      👥 Teammates: <strong>{feedbackSummary.teammates}</strong>
                    </span>
                    <span style={{ fontSize: '11.5px', padding: '4px 8px', background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: '4px' }}>
                      📅 Dates: <strong>{feedbackSummary.dates}</strong>
                    </span>
                    <span style={{ fontSize: '11.5px', padding: '4px 8px', background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: '4px' }}>
                      ❓ Other: <strong>{feedbackSummary.other}</strong>
                    </span>
                  </div>
                </div>
              )}

              {/* Unpaid Registrations List */}
              <div style={{ marginTop: '16px' }}>
                <div style={{ fontSize: '12px', fontWeight: 800, color: '#0B0F19', marginBottom: '8px' }}>
                  Unpaid Registrations ({unpaidList.length})
                </div>
                {unpaidList.length === 0 ? (
                  <p style={{ fontSize: '11.5px', color: '#64748B', margin: 0 }}>No unpaid registrations pending checkout.</p>
                ) : (
                  <div style={{ maxHeight: '280px', overflowY: 'auto', border: '1px solid #E2E8F0', borderRadius: '8px' }}>
                    <table style={{ width: '100%', fontSize: '11.5px', borderCollapse: 'collapse', textAlign: 'left' }}>
                      <thead style={{ background: '#F1F5F9', position: 'sticky', top: 0 }}>
                        <tr>
                          <th style={{ padding: '8px 10px' }}>Squad / Captain</th>
                          <th style={{ padding: '8px 10px' }}>Email</th>
                          <th style={{ padding: '8px 10px' }}>Registered</th>
                          <th style={{ padding: '8px 10px' }}>Reminders</th>
                          <th style={{ padding: '8px 10px', textAlign: 'right' }}>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {unpaidList.map((team) => (
                          <tr key={team.id} style={{ borderBottom: '1px solid #E2E8F0' }}>
                            <td style={{ padding: '8px 10px' }}>
                              <div style={{ fontWeight: 700 }}>{team.teamName}</div>
                              <div style={{ color: '#64748B', fontSize: '10.5px' }}>{team.captainName}</div>
                            </td>
                            <td style={{ padding: '8px 10px', color: '#475569' }}>{team.captainEmail}</td>
                            <td style={{ padding: '8px 10px', color: '#64748B' }}>
                              {team.registeredAt ? new Date(team.registeredAt).toLocaleDateString('en-IN') : '—'}
                            </td>
                            <td style={{ padding: '8px 10px' }}>
                              {team.unsubscribed ? (
                                <span style={{ color: '#DC2626', fontWeight: 700 }}>Unsubscribed</span>
                              ) : (
                                <span>{team.remindersSentCount} / 4 sent</span>
                              )}
                            </td>
                            <td style={{ padding: '8px 10px', textAlign: 'right' }}>
                              <button
                                type="button"
                                onClick={() => handleSendReminder(team.id)}
                                disabled={team.unsubscribed || team.remindersSentCount >= 4 || sendingReminderId === team.id}
                                style={{
                                  padding: '4px 10px',
                                  fontSize: '11px',
                                  fontWeight: 700,
                                  borderRadius: '4px',
                                  cursor: team.unsubscribed || team.remindersSentCount >= 4 ? 'not-allowed' : 'pointer',
                                  background: '#0B0F19',
                                  color: '#FFFFFF',
                                  border: 'none',
                                  opacity: team.unsubscribed || team.remindersSentCount >= 4 ? 0.4 : 1,
                                }}
                              >
                                {sendingReminderId === team.id ? 'Sending…' : 'Send Reminder Now'}
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Tab 3: Schedule & Duration */}
        {activeTab === 'schedule' && (
          <div id="config-panel-schedule" role="tabpanel" aria-labelledby="config-tab-schedule" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div style={{ background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: '12px', padding: '16px', boxShadow: '3px 3px 0 #0B0F19' }}>
              <div style={{ fontSize: '13px', fontWeight: 800, fontFamily: "'Space Grotesk', sans-serif", marginBottom: '12px', color: '#0B0F19' }}>
                📅 Schedule & Duration
              </div>
              
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#475569', marginBottom: '4px', fontFamily: "'JetBrains Mono', monospace" }}>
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
                  <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#475569', marginBottom: '4px', fontFamily: "'JetBrains Mono', monospace" }}>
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
                  <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#475569', marginBottom: '4px', fontFamily: "'JetBrains Mono', monospace" }}>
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
          </div>
        )}

        {/* Tab 4: Venue & Location */}
        {activeTab === 'venue' && (
          <div id="config-panel-venue" role="tabpanel" aria-labelledby="config-tab-venue" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div style={{ background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: '12px', padding: '16px', boxShadow: '3px 3px 0 #0B0F19' }}>
              <div style={{ fontSize: '13px', fontWeight: 800, fontFamily: "'Space Grotesk', sans-serif", marginBottom: '12px', color: '#0B0F19' }}>
                📍 Venue & Host Institution
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#475569', marginBottom: '4px', fontFamily: "'JetBrains Mono', monospace" }}>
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
                  <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#475569', marginBottom: '4px', fontFamily: "'JetBrains Mono', monospace" }}>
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
                  <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#475569', marginBottom: '4px', fontFamily: "'JetBrains Mono', monospace" }}>
                    Venue Zone / Hall Description
                  </label>
                  <input
                    type="text"
                    value={venueZone}
                    onChange={(e) => setVenueZone(e.target.value)}
                    style={{ width: '100%', padding: '8px 10px', fontSize: '12px', borderRadius: '6px', border: '1px solid #CBD5E1', boxSizing: 'border-box' }}
                    required
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#475569', marginBottom: '4px', fontFamily: "'JetBrains Mono', monospace" }}>
                      Campus Wi-Fi Network (SSID)
                    </label>
                    <input
                      type="text"
                      value={wifiSsid}
                      onChange={(e) => setWifiSsid(e.target.value)}
                      style={{ width: '100%', padding: '8px 10px', fontSize: '12px', borderRadius: '6px', border: '1px solid #CBD5E1', boxSizing: 'border-box' }}
                      required
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#475569', marginBottom: '4px', fontFamily: "'JetBrains Mono', monospace" }}>
                      Campus Wi-Fi Security Key
                    </label>
                    <input
                      type="text"
                      value={wifiPassword}
                      onChange={(e) => setWifiPassword(e.target.value)}
                      style={{ width: '100%', padding: '8px 10px', fontSize: '12px', borderRadius: '6px', border: '1px solid #CBD5E1', boxSizing: 'border-box' }}
                      required
                    />
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#475569', marginBottom: '4px', fontFamily: "'JetBrains Mono', monospace" }}>
                    Total Prize Display Text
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
        )}

        {/* Tab 5: Live Broadcast & Stream Settings */}
        {activeTab === 'broadcast' && (
          <div id="config-panel-broadcast" role="tabpanel" aria-labelledby="config-tab-broadcast" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div style={{ background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: '12px', padding: '16px', boxShadow: '3px 3px 0 #0B0F19' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px', flexWrap: 'wrap', gap: '8px' }}>
                <div style={{ fontSize: '13px', fontWeight: 800, fontFamily: "'Space Grotesk', sans-serif", color: '#0B0F19', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span>🔴 Live Broadcast & Stream Settings</span>
                  <span style={{ fontSize: '10px', padding: '2px 8px', borderRadius: '4px', background: liveStreamStatus === 'live' ? '#FEE2E2' : liveStreamStatus === 'standby' ? '#FEF3C7' : '#F1F5F9', color: liveStreamStatus === 'live' ? '#DC2626' : liveStreamStatus === 'standby' ? '#D97706' : '#475569', fontWeight: 800, border: `1px solid ${liveStreamStatus === 'live' ? '#FCA5A5' : liveStreamStatus === 'standby' ? '#FDE68A' : '#CBD5E1'}` }}>
                    {liveStreamStatus === 'live' ? '● LIVE ON AIR' : liveStreamStatus === 'standby' ? '⏸ STANDBY' : '○ OFFLINE'}
                  </span>
                </div>
                <a href="/live" target="_blank" rel="noopener noreferrer" style={{ fontSize: '11px', fontWeight: 700, color: '#4F46E5', textDecoration: 'none' }}>
                  Open /live Page ↗
                </a>
              </div>
              <p style={{ fontSize: '11.5px', color: '#64748B', margin: '0 0 14px', lineHeight: 1.5 }}>
                Configure the official live stream YouTube link, broadcast status, and stream headline. When live, this stream plays directly on the public <code style={{ background: '#F1F5F9', padding: '2px 5px', borderRadius: '4px' }}>/live</code> page.
              </p>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '14px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#475569', marginBottom: '4px', fontFamily: "'JetBrains Mono', monospace" }}>
                    Broadcast Status
                  </label>
                  <select
                    value={liveStreamStatus}
                    onChange={(e) => setLiveStreamStatus(e.target.value)}
                    style={{ width: '100%', padding: '8px 10px', fontSize: '12px', borderRadius: '6px', border: '1px solid #CBD5E1', boxSizing: 'border-box', background: '#FFFFFF', fontWeight: 700 }}
                  >
                    <option value="live">🟢 Live On Air (Play Stream)</option>
                    <option value="standby">⏸ Standby (Show Standby Screen / Intermission)</option>
                    <option value="offline">⚫ Offline (Broadcast Offline)</option>
                  </select>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#475569', marginBottom: '4px', fontFamily: "'JetBrains Mono', monospace" }}>
                    YouTube Stream or Video Link
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. https://www.youtube.com/watch?v=... or https://youtu.be/..."
                    value={liveStreamUrl}
                    onChange={(e) => setLiveStreamUrl(e.target.value)}
                    style={{ width: '100%', padding: '8px 10px', fontSize: '12px', borderRadius: '6px', border: '1px solid #CBD5E1', boxSizing: 'border-box' }}
                  />
                  <span style={{ fontSize: '10px', color: '#64748B', marginTop: '3px', display: 'block' }}>
                    Accepts YouTube watch link, youtu.be short link, live URL, or embed link.
                  </span>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#475569', marginBottom: '4px', fontFamily: "'JetBrains Mono', monospace" }}>
                    Stream Headline / Title
                  </label>
                  <input
                    type="text"
                    value={liveStreamTitle}
                    onChange={(e) => setLiveStreamTitle(e.target.value)}
                    placeholder="e.g. VAYUTHON 2026: Grand Finale & Main Dais Live Stream"
                    style={{ width: '100%', padding: '8px 10px', fontSize: '12px', borderRadius: '6px', border: '1px solid #CBD5E1', boxSizing: 'border-box' }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#475569', marginBottom: '4px', fontFamily: "'JetBrains Mono', monospace" }}>
                    Stream Description / Location
                  </label>
                  <input
                    type="text"
                    value={liveStreamDescription}
                    onChange={(e) => setLiveStreamDescription(e.target.value)}
                    placeholder="e.g. Real-time multi-camera coverage from Main Auditorium Dais"
                    style={{ width: '100%', padding: '8px 10px', fontSize: '12px', borderRadius: '6px', border: '1px solid #CBD5E1', boxSizing: 'border-box' }}
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Action Button at bottom of current view */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', paddingTop: '8px' }}>
          <button
            type="submit"
            disabled={saving}
            style={{
              background: '#0B0F19',
              color: '#FFFFFF',
              padding: '10px 24px',
              borderRadius: '8px',
              fontFamily: "'Space Grotesk', sans-serif",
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
