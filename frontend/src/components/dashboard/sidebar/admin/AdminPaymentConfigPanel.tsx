import React, { useEffect, useState } from 'react';

type SpotMode = 'portal' | 'cash' | 'both';
type VisitorMode = 'cash' | 'upi' | 'both';
type Gateway = 'razorpay' | 'cashfree';

type PaymentSection = 'portal' | 'squad' | 'visitors';

export default function AdminPaymentConfigPanel({ apiBase, token, section }: { apiBase: string; token: string; section: PaymentSection }) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [publicCheckoutEnabled, setPublicCheckoutEnabled] = useState(false);
  const [publicGateways, setPublicGateways] = useState<Gateway[]>([]);
  const [spotEnabled, setSpotEnabled] = useState(false);
  const [spotFee, setSpotFee] = useState(0);
  const [spotMode, setSpotMode] = useState<SpotMode>('both');
  const [visitorRegistrationEnabled, setVisitorRegistrationEnabled] = useState(true);
  const [visitorPaymentRequired, setVisitorPaymentRequired] = useState(false);
  const [visitorFee, setVisitorFee] = useState(0);
  const [visitorMode, setVisitorMode] = useState<VisitorMode>('both');

  useEffect(() => {
    const load = async () => {
      try {
        const response = await fetch(`${apiBase}/api/admin/config`, { headers: { Authorization: `Bearer ${token}` } });
        const data = await response.json();
        if (!response.ok || !data.success) throw new Error(data.error || 'Unable to load payment settings.');
        const config = data.config || {};
        setPublicCheckoutEnabled(Boolean(config.public_checkout_enabled));
        setPublicGateways(Array.isArray(config.enabled_payment_gateways)
          ? config.enabled_payment_gateways.filter((gateway: unknown): gateway is Gateway => gateway === 'razorpay' || gateway === 'cashfree')
          : []);
        setSpotEnabled(Boolean(config.spot_registration_enabled));
        setSpotFee(Number(config.spot_registration_fee || 0));
        if (['portal', 'cash', 'both'].includes(config.spot_registration_payment_mode)) setSpotMode(config.spot_registration_payment_mode);
        setVisitorRegistrationEnabled(config.visitor_registration_enabled !== false);
        setVisitorPaymentRequired(Boolean(config.visitor_payment_required));
        setVisitorFee(Number(config.visitor_fee || 0));
        if (['cash', 'upi', 'both'].includes(config.visitor_payment_mode)) setVisitorMode(config.visitor_payment_mode);
      } catch (error: any) { setMessage({ type: 'error', text: error.message || 'Unable to load payment settings.' }); } finally { setLoading(false); }
    };
    load();
  }, [apiBase, token]);

  const save = async (event: React.FormEvent) => {
    event.preventDefault(); setMessage(null);
    if (!Number.isFinite(spotFee) || spotFee < 0 || !Number.isFinite(visitorFee) || visitorFee < 0) { setMessage({ type: 'error', text: 'Fees must be valid, non-negative amounts.' }); return; }
    if (publicCheckoutEnabled && publicGateways.length === 0) { setMessage({ type: 'error', text: 'Select Razorpay or Cashfree before enabling public checkout.' }); return; }
    setSaving(true);
    try {
      const response = await fetch(`${apiBase}/api/admin/config`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ public_checkout_enabled: publicCheckoutEnabled, enabled_payment_gateways: publicGateways, spot_registration_enabled: spotEnabled, spot_registration_fee: Number(spotFee), spot_registration_payment_mode: spotMode, visitor_registration_enabled: visitorRegistrationEnabled, visitor_payment_required: visitorPaymentRequired, visitor_fee: Number(visitorFee), visitor_payment_mode: visitorMode }) });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || 'Unable to save payment settings.');
      setMessage({ type: 'success', text: 'Payment settings saved. Registration availability and selected payment methods are live immediately.' });
    } catch (error: any) { setMessage({ type: 'error', text: error.message || 'Unable to save payment settings.' }); } finally { setSaving(false); }
  };

  if (loading) return <div style={{ padding: 30, textAlign: 'center', color: '#64748B', fontFamily: "'JetBrains Mono', monospace" }}>Loading payment settings…</div>;
  const card: React.CSSProperties = { background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: 12, padding: 18, boxShadow: '3px 3px 0 #0B0F19' };
  const input: React.CSSProperties = { width: '100%', padding: '8px 10px', fontSize: 12, borderRadius: 6, border: '1px solid #CBD5E1', boxSizing: 'border-box' };
  const toggleGateway = (gateway: Gateway) => setPublicGateways((current) => current.includes(gateway) ? current.filter((item) => item !== gateway) : [...current, gateway]);
  return <form onSubmit={save} style={{ display: 'grid', gap: 16 }}>
    {message && <p role="status" style={{ margin: 0, padding: '10px 12px', borderRadius: 8, color: message.type === 'success' ? '#065F46' : '#991B1B', background: message.type === 'success' ? '#ECFDF5' : '#FEF2F2', border: `1px solid ${message.type === 'success' ? '#A7F3D0' : '#FECACA'}` }}>{message.text}</p>}
    {section === 'portal' && <section style={card}><div className="dashboard-eyebrow">// PUBLIC SQUAD CHECKOUT</div><h2 className="dashboard-panel-title">Portal payment</h2><p className="dashboard-panel-copy">This is the source of truth for public squad checkout. Registration must also be open in Event Config. Enable it only after the selected gateways have valid live credentials and tested webhooks.</p><div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'center' }}><label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, fontWeight: 700, minHeight: 36 }}><input type="checkbox" checked={publicCheckoutEnabled} onChange={(event) => setPublicCheckoutEnabled(event.target.checked)} /> Enable public portal checkout</label><fieldset disabled={!publicCheckoutEnabled} style={{ display: 'flex', gap: 14, padding: 0, margin: 0, border: 0 }}><label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}><input type="checkbox" checked={publicGateways.includes('razorpay')} onChange={() => toggleGateway('razorpay')} /> Razorpay</label><label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}><input type="checkbox" checked={publicGateways.includes('cashfree')} onChange={() => toggleGateway('cashfree')} /> Cashfree</label></fieldset></div></section>}
    {section === 'squad' && <section style={card}><div className="dashboard-eyebrow">// ON-SITE SQUAD PAYMENTS</div><h2 className="dashboard-panel-title">Spot registration checkout</h2><p className="dashboard-panel-copy">This dashboard setting is the source of truth for walk-in squad payment methods. Portal checkout requires configured gateway credentials on the server.</p><div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'end' }}><label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, fontWeight: 700, minHeight: 36 }}><input type="checkbox" checked={spotEnabled} onChange={(event) => setSpotEnabled(event.target.checked)} /> Enable on-site registration</label><label style={{ width: 'min(220px, 100%)', fontSize: 11, fontWeight: 700 }}>Fee (₹ INR / squad)<input disabled={!spotEnabled} type="number" min="0" step="1" style={{ ...input, marginTop: 4, background: spotEnabled ? '#fff' : '#F1F5F9' }} value={spotFee} onChange={(event) => setSpotFee(Number(event.target.value))} /></label><label style={{ width: 'min(280px, 100%)', fontSize: 11, fontWeight: 700 }}>Allowed payment method<select disabled={!spotEnabled} style={{ ...input, marginTop: 4, background: spotEnabled ? '#fff' : '#F1F5F9' }} value={spotMode} onChange={(event) => setSpotMode(event.target.value as SpotMode)}><option value="both">Portal or cash to onboarder</option><option value="portal">Portal payment only</option><option value="cash">Cash to onboarder only</option></select></label></div></section>}
    {section === 'visitors' && <section style={card}><div className="dashboard-eyebrow">// VISITOR ADMISSION</div><h2 className="dashboard-panel-title">Visitor registration and payments</h2><p className="dashboard-panel-copy">Open or close visitor admissions for the onboarder desk. When open, optionally collect an admission fee; UPI admissions require a UTR.</p><div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'end' }}><label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, fontWeight: 700, minHeight: 36 }}><input type="checkbox" checked={visitorRegistrationEnabled} onChange={(event) => setVisitorRegistrationEnabled(event.target.checked)} /> Enable visitor registration</label><label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, fontWeight: 700, minHeight: 36 }}><input disabled={!visitorRegistrationEnabled} type="checkbox" checked={visitorPaymentRequired} onChange={(event) => setVisitorPaymentRequired(event.target.checked)} /> Require visitor payment</label><label style={{ width: 'min(220px, 100%)', fontSize: 11, fontWeight: 700 }}>Fee (₹)<input disabled={!visitorRegistrationEnabled || !visitorPaymentRequired} type="number" min="0" step="1" style={{ ...input, marginTop: 4, background: visitorRegistrationEnabled && visitorPaymentRequired ? '#fff' : '#F1F5F9' }} value={visitorFee} onChange={(event) => setVisitorFee(Number(event.target.value))} /></label><label style={{ width: 'min(240px, 100%)', fontSize: 11, fontWeight: 700 }}>Allowed payment method<select disabled={!visitorRegistrationEnabled || !visitorPaymentRequired} style={{ ...input, marginTop: 4, background: visitorRegistrationEnabled && visitorPaymentRequired ? '#fff' : '#F1F5F9' }} value={visitorMode} onChange={(event) => setVisitorMode(event.target.value as VisitorMode)}><option value="both">Cash or UPI</option><option value="cash">Cash only</option><option value="upi">UPI only</option></select></label></div></section>}
    <div style={{ display: 'flex', justifyContent: 'flex-end' }}><button className="btn-builder-orange" type="submit" disabled={saving} style={{ border: 'none', cursor: saving ? 'not-allowed' : 'pointer' }}>{saving ? 'Saving…' : 'Save payment settings'}</button></div>
  </form>;
}
