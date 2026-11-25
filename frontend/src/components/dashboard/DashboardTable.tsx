import type { ReactNode } from 'react';

export default function DashboardTable({ label, minWidth, children }: {
  label: string;
  minWidth: number;
  children: ReactNode;
}) {
  return (
    <div className="dashboard-table-scroll" role="region" aria-label={label} tabIndex={0}>
      <table className="dashboard-table" style={{ minWidth }} aria-label={label}>
        {children}
      </table>
    </div>
  );
}
