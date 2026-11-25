import type { ReactNode } from 'react';

export default function DashboardStatus({ tone = 'neutral', children }: {
  tone?: 'neutral' | 'success' | 'warning' | 'danger';
  children: ReactNode;
}) {
  return <span className={`dashboard-record-status dashboard-record-status--${tone}`}>{children}</span>;
}
