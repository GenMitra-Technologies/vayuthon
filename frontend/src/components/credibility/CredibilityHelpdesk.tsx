import React, { useState, useEffect } from 'react';

export default function CredibilityHelpdesk() {
  const [contacts, setContacts] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);

  const apiBase =
    (typeof window !== 'undefined' && (window as any).PUBLIC_API_URL) ||
    import.meta.env.PUBLIC_API_URL ||
    'https://vayuthonapi.genmitra.com';

  useEffect(() => {
    fetch(`${apiBase}/api/content/credibility`)
      .then((res) => res.json())
      .then((data) => {
        if (data.success && data.credibility?.verified_contacts) {
          setContacts(data.credibility.verified_contacts);
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const isPublished = Boolean(
    contacts?.is_published === true &&
    contacts?.convenor_name &&
    contacts?.convenor_name.trim().length > 0
  );

  return (
    <div style={{ background: '#0B0F19', color: '#FFFFFF', borderRadius: '16px', padding: '32px 28px', boxShadow: '6px 6px 0 #FF5500' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '12px' }}>
        <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', fontWeight: 800, color: '#FF5500', textTransform: 'uppercase' }}>
          // VERIFIED INSTITUTIONAL HELPDESK
        </span>
        <span style={{
          fontFamily: "'JetBrains Mono', monospace",
          fontSize: '10.5px',
          fontWeight: 800,
          color: isPublished ? '#10B981' : '#F59E0B',
          background: isPublished ? 'rgba(16, 185, 129, 0.15)' : 'rgba(245, 158, 11, 0.15)',
          border: `1px solid ${isPublished ? 'rgba(16, 185, 129, 0.4)' : 'rgba(245, 158, 11, 0.4)'}`,
          padding: '2px 8px',
          borderRadius: '4px'
        }}>
          {isPublished ? 'VERIFIED ACTIVE' : 'WILL BE ADDED SOON'}
        </span>
      </div>

      <h3 style={{ fontSize: '22px', fontWeight: 800, margin: '0 0 10px' }}>
        Direct Convener Contacts
      </h3>

      {isPublished ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '16px', fontSize: '13.5px', marginTop: '16px' }}>
          <div>
            <div style={{ color: '#94A3B8', fontSize: '11px', textTransform: 'uppercase' }}>Chalapathi University Host Desk:</div>
            <strong style={{ color: '#FFFFFF', fontSize: '15px' }}>{contacts.convenor_name}</strong>
            {contacts.convenor_title && <div style={{ color: '#94A3B8', fontSize: '12px' }}>{contacts.convenor_title}</div>}
            {contacts.host_email && <div style={{ color: '#CBD5E1', marginTop: '4px' }}>Email: {contacts.host_email}</div>}
            {contacts.host_phone && <div style={{ color: '#CBD5E1' }}>Hotline: {contacts.host_phone}</div>}
          </div>
          <div>
            <div style={{ color: '#94A3B8', fontSize: '11px', textTransform: 'uppercase' }}>GenMitra Organizing Directorate:</div>
            <strong style={{ color: '#FFFFFF', fontSize: '15px' }}>{contacts.organizer || 'GenMitra Innovations LLP'}</strong>
            {contacts.organizer_email && <div style={{ color: '#CBD5E1', marginTop: '4px' }}>Email: {contacts.organizer_email}</div>}
            {contacts.organizer_phone && <div style={{ color: '#CBD5E1' }}>Hotline: {contacts.organizer_phone}</div>}
          </div>
        </div>
      ) : (
        <div>
          <p style={{ color: '#94A3B8', fontSize: '14px', margin: '0 0 20px', lineHeight: 1.6, maxWidth: '680px' }}>
            {contacts?.message ||
              'Official institutional convener desk contacts and direct hotlines for Chalapathi University and GenMitra Innovations will be announced soon upon final committee appointment.'}
          </p>
          <div style={{ background: 'rgba(255, 255, 255, 0.05)', border: '1px dashed rgba(255, 255, 255, 0.2)', borderRadius: '10px', padding: '18px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '14px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <span style={{ fontSize: '24px' }}>⏳</span>
              <div>
                <div style={{ fontSize: '13.5px', fontWeight: 700, color: '#FFFFFF' }}>Committee Appointments in Progress</div>
                <div style={{ fontSize: '12px', color: '#94A3B8' }}>For any immediate institutional inquiries, reach out to general event support.</div>
              </div>
            </div>
            <a
              href="/contact"
              className="btn-builder-white"
              style={{ fontSize: '12px', padding: '8px 16px', textDecoration: 'none' }}
            >
              General Event Support →
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
