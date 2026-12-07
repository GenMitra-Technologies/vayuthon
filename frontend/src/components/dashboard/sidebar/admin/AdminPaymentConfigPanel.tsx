import DashboardLoader from '../../DashboardLoader';
import { DEFAULT_SPOT_REGISTRATION_SURCHARGE, MAX_SPOT_REGISTRATION_SURCHARGE, REGISTRATION_PLANS, SPOT_REGISTRATION_SURCHARGE_LABEL } from '../../../../../../shared/registration-plans';
import React, { useEffect, useId, useState } from 'react';
import './payment-method-settings.css';

type SpotMode = 'portal' | 'cash' | 'both';
type VisitorMode = 'cash' | 'upi' | 'both';
type Gateway = 'razorpay' | 'cashfree';

type PaymentSection = 'portal' | 'squad' | 'visitors';

const gateways = { razorpay: 'Razorpay', cashfree: 'Cashfree' } as const;
const visitorMethods = { both: 'Cash or UPI', cash: 'Cash only', upi: 'UPI only' } as const;
const rupees = (amount: number) => `₹${amount.toLocaleString('en-IN')}`;

export default function AdminPaymentConfigPanel({ apiBase, token, section }: { apiBase: string; token: string; section: PaymentSection }) {
  const surchargeModeId = useId();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [publicCheckoutEnabled, setPublicCheckoutEnabled] = useState(false);
  const [publicGateways, setPublicGateways] = useState<Gateway[]>([]);
  const [spotEnabled, setSpotEnabled] = useState(false);
  const [surchargeMode, setSurchargeMode] = useState<'shared' | 'per_plan'>('shared');
  const [teamPassSurcharge, setTeamPassSurcharge] = useState<number>(DEFAULT_SPOT_REGISTRATION_SURCHARGE);
  const [mealsSurcharge, setMealsSurcharge] = useState<number>(DEFAULT_SPOT_REGISTRATION_SURCHARGE);
  const [spotSurcharge, setSpotSurcharge] = useState<number>(DEFAULT_SPOT_REGISTRATION_SURCHARGE);
  const [spotMode, setSpotMode] = useState<SpotMode>('both');
  const [visitorRegistrationEnabled, setVisitorRegistrationEnabled] = useState(true);
  const [visitorPaymentRequired, setVisitorPaymentRequired] = useState(false);
  const [visitorFee, setVisitorFee] = useState(0);
  const [visitorMode, setVisitorMode] = useState<VisitorMode>('both');

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLoadError('');
    const load = async () => {
      try {
        const response = await fetch(`${apiBase}/api/admin/config`, { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal });
        const data = await response.json();
        if (!response.ok || !data?.success || !data.config || typeof data.config !== 'object' || Array.isArray(data.config)) {
          throw new Error(data?.error || 'Unable to load payment settings.');
        }
        if (controller.signal.aborted) return;
        const config = data.config;
        setPublicCheckoutEnabled(Boolean(config.public_checkout_enabled));
        setPublicGateways(Array.isArray(config.enabled_payment_gateways)
          ? config.enabled_payment_gateways.filter((gateway: unknown): gateway is Gateway => gateway === 'razorpay' || gateway === 'cashfree')
          : []);
        setSpotEnabled(Boolean(config.spot_registration_enabled));
        setSurchargeMode(config.spot_registration_surcharge_mode === 'per_plan' ? 'per_plan' : 'shared');
        setTeamPassSurcharge(Number(config.spot_team_pass_surcharge ?? DEFAULT_SPOT_REGISTRATION_SURCHARGE));
        setMealsSurcharge(Number(config.spot_team_pass_meals_surcharge ?? DEFAULT_SPOT_REGISTRATION_SURCHARGE));
        setSpotSurcharge(Number(config.spot_registration_surcharge ?? DEFAULT_SPOT_REGISTRATION_SURCHARGE));
        if (['portal', 'cash', 'both'].includes(config.spot_registration_payment_mode)) setSpotMode(config.spot_registration_payment_mode);
        setVisitorRegistrationEnabled(config.visitor_registration_enabled !== false);
        setVisitorPaymentRequired(Boolean(config.visitor_payment_required));
        setVisitorFee(Number(config.visitor_fee || 0));
        if (['cash', 'upi', 'both'].includes(config.visitor_payment_mode)) setVisitorMode(config.visitor_payment_mode);
      } catch (error: any) {
        if (!controller.signal.aborted) setLoadError(error.message || 'Unable to load payment settings.');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };
    void load();
    return () => controller.abort();
  }, [apiBase, token, loadAttempt]);

  const save = async (event: React.SubmitEvent) => {
    event.preventDefault();
    if (loading || loadError || saving) return;
    setMessage(null);
    if (section === 'visitors' && (!Number.isFinite(visitorFee) || visitorFee < 0)) { setMessage({ type: 'error', text: 'Fees must be valid, non-negative amounts.' }); return; }
    if (section === 'portal' && publicCheckoutEnabled && publicGateways.length === 0) { setMessage({ type: 'error', text: 'Select Razorpay or Cashfree before enabling public checkout.' }); return; }
    setSaving(true);
    try {
      const updates = section === 'squad' ? {
        spot_registration_enabled: spotEnabled,
        spot_registration_payment_mode: spotMode,
        spot_registration_surcharge_mode: surchargeMode,
        spot_registration_surcharge: spotSurcharge,
        spot_team_pass_surcharge: teamPassSurcharge,
        spot_team_pass_meals_surcharge: mealsSurcharge,
      } : section === 'portal' ? {
        public_checkout_enabled: publicCheckoutEnabled,
        enabled_payment_gateways: publicGateways,
      } : {
        visitor_registration_enabled: visitorRegistrationEnabled,
        visitor_payment_required: visitorPaymentRequired,
        visitor_fee: visitorFee,
        visitor_payment_mode: visitorMode,
      };
      const response = await fetch(`${apiBase}/api/admin/config`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(updates),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || 'Unable to save payment settings.');
      setMessage({ type: 'success', text: 'Payment settings saved. Registration availability and selected payment methods are live immediately.' });
    } catch (error: any) { setMessage({ type: 'error', text: error.message || 'Unable to save payment settings.' }); } finally { setSaving(false); }
  };

  if (loading) return <DashboardLoader>Loading payment settings…</DashboardLoader>;
  if (loadError) return <section className="dashboard-panel">
    <h2 className="dashboard-panel-title">Payment settings unavailable</h2>
    <p className="dashboard-panel-copy" role="alert">{loadError}</p>
    <button type="button" className="btn-builder-orange" onClick={() => { setLoading(true); setLoadAttempt(value => value + 1); }}>Retry payment settings</button>
  </section>;
  const card: React.CSSProperties = { background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: 12, padding: 18, boxShadow: '3px 3px 0 #0B0F19' };
  const toggleGateway = (gateway: Gateway) => setPublicGateways((current) => current.includes(gateway) ? current.filter((item) => item !== gateway) : [...current, gateway]);
  return <form onSubmit={save} style={{ display: 'grid', gap: 16 }}>
    {message && <p role="status" style={{ margin: 0, padding: '10px 12px', borderRadius: 8, color: message.type === 'success' ? '#065F46' : '#991B1B', background: message.type === 'success' ? '#ECFDF5' : '#FEF2F2', border: `1px solid ${message.type === 'success' ? '#A7F3D0' : '#FECACA'}` }}>{message.text}</p>}
    {section === 'portal' && (
      <section className="payment-settings" style={card}>
        <div className="payment-settings__header">
          <div>
            <h2 className="dashboard-panel-title">Portal checkout</h2>
            <p className="dashboard-panel-copy">Choose the gateways squads can use to pay online.</p>
          </div>
          <label className="payment-settings__availability">
            <input type="checkbox" checked={publicCheckoutEnabled} onChange={(event) => setPublicCheckoutEnabled(event.target.checked)} />
            Enable public portal checkout
          </label>
        </div>
        <div className="payment-settings__grid">
          <div className="payment-settings__controls">
            <fieldset className="payment-settings__modes" disabled={!publicCheckoutEnabled}>
              <legend>Payment gateways</legend>
              <div className="payment-settings__choices">
                {(Object.keys(gateways) as Gateway[]).map((gateway) => (
                  <label key={gateway} className="payment-settings__choice">
                    <input type="checkbox" checked={publicGateways.includes(gateway)} onChange={() => toggleGateway(gateway)} />
                    {gateways[gateway]}
                  </label>
                ))}
              </div>
            </fieldset>
            <p className="payment-settings__hint">Public registration must be open in Event Config for squads to check out.</p>
          </div>
          <div className="payment-settings__preview">
            <h3>Checkout preview</h3>
            <p>{!publicCheckoutEnabled ? 'Public portal checkout is off.'
              : publicGateways.length ? `Online payment options: ${publicGateways.map((gateway) => gateways[gateway]).join(', ')}.`
              : 'Select at least one gateway to enable checkout.'}</p>
          </div>
        </div>
      </section>
    )}
    {section === 'squad' && (
      <section className="payment-settings" style={card}>
        <div className="payment-settings__header">
          <div>
            <h2 className="dashboard-panel-title">Spot registration checkout</h2>
            <p className="dashboard-panel-copy">Set walk-in prices and choose how squads can pay.</p>
          </div>
          <label className="payment-settings__availability">
            <input type="checkbox" checked={spotEnabled} onChange={(event) => setSpotEnabled(event.target.checked)} />
            Enable spot registration
          </label>
        </div>

        <div className="payment-settings__grid">
          <div className="payment-settings__controls">
            <fieldset className="payment-settings__modes">
              <legend>Surcharge pricing</legend>
              <div className="payment-settings__choices">
                <label className="payment-settings__choice">
                  <input type="radio" name={surchargeModeId} checked={surchargeMode === 'shared'} onChange={() => setSurchargeMode('shared')} />
                  Same for both plans
                </label>
                <label className="payment-settings__choice">
                  <input type="radio" name={surchargeModeId} checked={surchargeMode === 'per_plan'} onChange={() => setSurchargeMode('per_plan')} />
                  Separate by plan
                </label>
              </div>
            </fieldset>
            <div className="payment-settings__choices">
              {(surchargeMode === 'shared'
                ? [{ label: SPOT_REGISTRATION_SURCHARGE_LABEL, value: spotSurcharge, set: setSpotSurcharge }]
                : [
                  { label: 'Team Pass surcharge', value: teamPassSurcharge, set: setTeamPassSurcharge },
                  { label: 'Team Pass + Meals surcharge', value: mealsSurcharge, set: setMealsSurcharge },
                ]
              ).map(({ label, value, set }) => (
                <label key={label} className="payment-settings__field">
                  {label}
                  <input type="number" required min={0} max={MAX_SPOT_REGISTRATION_SURCHARGE} step={1} value={value} onChange={(event) => set(Number(event.target.value))} />
                </label>
              ))}
            </div>
            <p className="payment-settings__hint">Amounts are in rupees per squad. Enter 0 to waive a surcharge.</p>

            <label className="payment-settings__field">
              Allowed payment methods
              <select value={spotMode} onChange={(event) => setSpotMode(event.target.value as SpotMode)}>
                <option value="both">Online checkout or desk payment</option>
                <option value="portal">Online checkout only</option>
                <option value="cash">Cash or UPI at the desk only</option>
              </select>
            </label>
          </div>

          <div className="payment-settings__preview">
            <h3>Spot prices per squad</h3>
            {Object.values(REGISTRATION_PLANS).map((plan) => {
              const surcharge = surchargeMode === 'shared' ? spotSurcharge : plan.mealsIncluded ? mealsSurcharge : teamPassSurcharge;
              return (
                <div key={plan.id} className="payment-settings__plan">
                  <div>
                    <strong>{plan.name}</strong>
                    <small>{rupees(plan.price)} + {rupees(surcharge)} surcharge</small>
                  </div>
                  <strong className="payment-settings__total">{rupees(plan.price + surcharge)}</strong>
                </div>
              );
            })}
          </div>
        </div>
      </section>
    )}
    {section === 'visitors' && (
      <section className="payment-settings" style={card}>
        <div className="payment-settings__header">
          <div>
            <h2 className="dashboard-panel-title">Visitor admission</h2>
            <p className="dashboard-panel-copy">Choose whether the desk admits visitors and collects a fee.</p>
          </div>
          <label className="payment-settings__availability">
            <input type="checkbox" checked={visitorRegistrationEnabled} onChange={(event) => setVisitorRegistrationEnabled(event.target.checked)} />
            Enable visitor registration
          </label>
        </div>
        <div className="payment-settings__grid">
          <div className="payment-settings__controls">
            <label className="payment-settings__choice">
              <input disabled={!visitorRegistrationEnabled} type="checkbox" checked={visitorPaymentRequired} onChange={(event) => setVisitorPaymentRequired(event.target.checked)} />
              Require visitor payment
            </label>
            {visitorRegistrationEnabled && visitorPaymentRequired && (
              <>
                <div className="payment-settings__choices">
                  <label className="payment-settings__field">
                    Fee per visitor (₹)
                    <input required type="number" min={0} step={1} value={visitorFee} onChange={(event) => setVisitorFee(Number(event.target.value))} />
                  </label>
                  <label className="payment-settings__field">
                    Allowed payment methods
                    <select value={visitorMode} onChange={(event) => setVisitorMode(event.target.value as VisitorMode)}>
                      {Object.entries(visitorMethods).map(([mode, label]) => <option key={mode} value={mode}>{label}</option>)}
                    </select>
                  </label>
                </div>
                {visitorMode !== 'cash' && <p className="payment-settings__hint">Desk staff record the UPI transaction reference (UTR).</p>}
              </>
            )}
          </div>
          <div className="payment-settings__preview">
            <h3>Admission preview</h3>
            <div className="payment-settings__plan">
              <strong>{!visitorRegistrationEnabled ? 'Registration closed' : visitorPaymentRequired && visitorFee > 0 ? 'Paid admission' : 'Free admission'}</strong>
              {visitorRegistrationEnabled && <strong className="payment-settings__total">{rupees(visitorPaymentRequired ? visitorFee : 0)}</strong>}
            </div>
            {visitorRegistrationEnabled && visitorPaymentRequired && visitorFee > 0 && <p>{visitorMethods[visitorMode]}</p>}
          </div>
        </div>
      </section>
    )}
    <div style={{ display: 'flex', justifyContent: 'flex-end' }}><button className="btn-builder-orange" type="submit" disabled={saving} style={{ border: 'none', cursor: saving ? 'not-allowed' : 'pointer' }}>{saving ? 'Saving…' : 'Save payment settings'}</button></div>
  </form>;
}
