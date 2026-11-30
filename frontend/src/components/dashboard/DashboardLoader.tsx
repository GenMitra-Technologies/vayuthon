import type { ReactNode } from 'react';
import './dashboard-loader.css';

export default function DashboardLoader({ children = 'Loading workspace…', compact = false }: { children?: ReactNode; compact?: boolean }) {
  return (
    <div className={compact ? 'dashboard-loader dashboard-loader--compact' : 'dashboard-loader'} role="status" aria-label={typeof children === 'string' ? children : 'Loading workspace'}>
      <span className="dashboard-loader__skeleton" aria-hidden="true">
        <i /><i /><i />
      </span>
      <span className="dashboard-loader__label">{children}</span>
    </div>
  );
}
