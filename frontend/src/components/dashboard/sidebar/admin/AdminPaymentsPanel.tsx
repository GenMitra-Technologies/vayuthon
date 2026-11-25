import React, { useState } from 'react';
import AdminPaymentConfigPanel from './AdminPaymentConfigPanel';

type PaymentTab = 'portal' | 'squad' | 'visitors';

const tabs: { id: PaymentTab; label: string }[] = [
  { id: 'portal', label: 'Portal checkout' },
  { id: 'squad', label: 'Squad desk' },
  { id: 'visitors', label: 'Visitor admission' },
];

export default function AdminPaymentsPanel({ apiBase, token }: { apiBase: string; token: string }) {
  const [activeTab, setActiveTab] = useState<PaymentTab>('portal');

  return (
    <div className="admin-payments-workspace">
      <div className="admin-payment-tabs" role="group" aria-label="Payment method sections">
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
        <AdminPaymentConfigPanel apiBase={apiBase} token={token} section={activeTab} />
      </div>
    </div>
  );
}
