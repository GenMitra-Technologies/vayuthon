import React, { useState } from 'react';
import AdminCouponsPanel from './AdminCouponsPanel';
import AdminPaymentConfigPanel from './AdminPaymentConfigPanel';
import AdminRegistrationPlanUpgrades from './AdminRegistrationPlanUpgrades';

type PaymentTab = 'portal' | 'squad' | 'visitors' | 'coupons' | 'upgrades';

const tabs: { id: PaymentTab; label: string }[] = [
  { id: 'portal', label: 'Portal checkout' },
  { id: 'squad', label: 'Squad desk' },
  { id: 'visitors', label: 'Visitor admission' },
  { id: 'coupons', label: 'Discount coupons' },
  { id: 'upgrades', label: 'Plan upgrades' },
];

export default function AdminPaymentsPanel({ apiBase, token }: { apiBase: string; token: string }) {
  const [activeTab, setActiveTab] = useState<PaymentTab>('portal');
  const settingsTab = activeTab === 'coupons' || activeTab === 'upgrades' ? 'portal' : activeTab;

  return (
    <div className="admin-payments-workspace">
      <div className="admin-payment-tabs" role="group" aria-label="Payment settings sections">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            aria-pressed={activeTab === tab.id}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="admin-payment-content">
        <div hidden={activeTab === 'coupons' || activeTab === 'upgrades'}>
          <AdminPaymentConfigPanel apiBase={apiBase} token={token} section={settingsTab} />
        </div>
        <div hidden={activeTab !== 'coupons'}>
          <AdminCouponsPanel apiBase={apiBase} token={token} />
        </div>
        {activeTab === 'upgrades' && <AdminRegistrationPlanUpgrades apiBase={apiBase} token={token} />}
      </div>
    </div>
  );
}
