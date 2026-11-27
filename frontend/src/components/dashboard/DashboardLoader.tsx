import type { ReactNode } from 'react';
import './dashboard-loader.css';

export default function DashboardLoader({ children = 'Loading workspace…', compact = false }: { children?: ReactNode; compact?: boolean }) {
  return (
    <div className={compact ? 'dashboard-loader dashboard-loader--compact' : 'dashboard-loader'} role="status">
      <span className="dashboard-loader__spinner" aria-hidden="true" />
      <span>{children}</span>
    </div>
  );
}
