import React, { useState, useEffect } from 'react';
import { eventData } from '../../data/event';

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

  const facultyConvener = eventData.contacts.facultyConvener || (contacts?.is_published && contacts?.convenor_name ? {
    name: contacts.convenor_name,
    title: contacts.convenor_title || 'Faculty Convener, Chalapathi University',
    email: contacts.host_email,
    phone: contacts.host_phone,
  } : null);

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
          color: '#10B981',
          background: 'rgba(16, 185, 129, 0.15)',
          border: '1px solid rgba(16, 185, 129, 0.4)',
          padding: '2px 8px',
          borderRadius: '4px'
        }}>
          ACTIVE HELPDESK
        </span>
      </div>

      <h3 style={{ fontSize: '22px', fontWeight: 800, margin: '0 0 10px' }}>
        Direct Convener Contacts
      </h3>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '20px', fontSize: '13.5px', marginTop: '16px' }}>
        {facultyConvener && (
          <div style={{ background: 'rgba(255, 255, 255, 0.04)', padding: '16px 18px', borderRadius: '10px', border: '1px solid rgba(255, 255, 255, 0.1)' }}>
            <div style={{ color: '#94A3B8', fontSize: '11px', textTransform: 'uppercase', marginBottom: '4px' }}>Chalapathi Faculty Convener:</div>
            <strong style={{ color: '#FFFFFF', fontSize: '15px' }}>{facultyConvener.name}</strong>
            {facultyConvener.title && <div style={{ color: '#94A3B8', fontSize: '12px', marginTop: '2px' }}>{facultyConvener.title}</div>}
            {facultyConvener.email && <div style={{ color: '#CBD5E1', marginTop: '6px' }}>Email: <a href={`mailto:${facultyConvener.email}`} style={{ color: '#FF5500' }}>{facultyConvener.email}</a></div>}
            {facultyConvener.phone && <div style={{ color: '#CBD5E1', marginTop: '2px' }}>Hotline: <a href={`tel:${facultyConvener.phone}`} style={{ color: '#FF5500' }}>{facultyConvener.phone}</a></div>}
          </div>
        )}

        <div style={{ background: 'rgba(255, 255, 255, 0.04)', padding: '16px 18px', borderRadius: '10px', border: '1px solid rgba(255, 255, 255, 0.1)' }}>
          <div style={{ color: '#94A3B8', fontSize: '11px', textTransform: 'uppercase', marginBottom: '4px' }}>General Event Support:</div>
          <strong style={{ color: '#FFFFFF', fontSize: '15px' }}>GenMitra Innovations LLP</strong>
          <div style={{ color: '#CBD5E1', marginTop: '6px' }}>
            Email: <a href={`mailto:${eventData.contacts.helpdeskEmail}`} style={{ color: '#FF5500', textDecoration: 'none' }}>{eventData.contacts.helpdeskEmail}</a>
          </div>
          <div style={{ color: '#CBD5E1', marginTop: '2px' }}>
            Phone: <a href={`tel:${eventData.contacts.helpdeskPhone.replace(/\s+/g, '')}`} style={{ color: '#FF5500', textDecoration: 'none' }}>{eventData.contacts.helpdeskPhone}</a>
          </div>
        </div>
      </div>
    </div>
  );
}
