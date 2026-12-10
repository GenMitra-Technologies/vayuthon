import type { ReactNode } from 'react';
import DashboardStatus from '../../DashboardStatus';
import DashboardTable from '../../DashboardTable';
import type { PresentationAccount, PresentationPayment, PresentationOverview as PresentationOverviewResult } from '../../../../../../shared/showcase-registration';
import { dateLabel, labelize, moneyLabel } from './showcase-ui-utils';

const countFormat = new Intl.NumberFormat('en-IN');
const dayFormat = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'UTC' });
function presentationDate(value: string | null) {
  if (!value || !Number.isFinite(Date.parse(value))) return '—';
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? dayFormat.format(new Date(value)) : dateLabel(value);
}
type Row = { id: string; heading: string; cells: { label: string; value: ReactNode }[] };

function ReadOnlyRecords({ label, heading, rows }: { label: string; heading: string; rows: Row[] }) {
  if (!rows.length) return null;
  return <>
    <div className="showcase-desktop-table">
      <DashboardTable label={label} minWidth={520}>
        <thead><tr><th scope="col">{heading}</th>
          {rows[0].cells.map(cell => <th key={cell.label} scope="col">{cell.label}</th>)}</tr></thead>
        <tbody>{rows.map(row => <tr key={row.id}><th scope="row">{row.heading}</th>
          {row.cells.map(cell => <td key={cell.label}>{cell.value}</td>)}</tr>)}</tbody>
      </DashboardTable>
    </div>
    <ul className="showcase-list showcase-mobile-list" aria-label={label}>{rows.map(row => <li key={row.id}>
      <div><strong>{row.heading}</strong><dl className="showcase-values">{row.cells.map(cell =>
        <div key={cell.label}><dt>{cell.label}</dt><dd>{cell.value}</dd></div>,
      )}</dl></div>
    </li>)}</ul>
  </>;
}

export function PresentationOverview({ counts }: Pick<PresentationOverviewResult, 'counts'>) {
  const cards = [
    { title: 'Total squads', value: countFormat.format(counts.squads), note: `${countFormat.format(counts.confirmed)} confirmed squads` },
    { title: 'Registered accounts', value: countFormat.format(counts.accounts), note: 'Accounts in this presentation' },
    { title: 'Payments', value: countFormat.format(counts.payments), note: `${countFormat.format(counts.paidPayments)} paid records` },
    { title: 'Paid amount in view', value: moneyLabel(counts.paidAmount, counts.currency), note: 'Not an official revenue total' },
  ];
  return <dl className="showcase-count-grid">{cards.map(card => <div key={card.title}>
    <dt>{card.title}</dt><dd>{card.value}</dd><dd className="showcase-count-note">{card.note}</dd>
  </div>)}</dl>;
}

export function PresentationAccounts({ records }: { records: PresentationAccount[] }) {
  return <ReadOnlyRecords label="Presentation accounts" heading="Account" rows={records.map(row => ({
    id: row.id, heading: row.displayName, cells: [
      { label: 'Role', value: <DashboardStatus>{labelize(row.role)}</DashboardStatus> },
      { label: 'Registered', value: presentationDate(row.createdAt) },
    ],
  }))} />;
}

export function PresentationPayments({ records }: { records: PresentationPayment[] }) {
  return <ReadOnlyRecords label="Presentation payments" heading="Squad" rows={records.map(row => ({
    id: row.id, heading: row.teamName, cells: [
      { label: 'Squad ID', value: row.squadId },
      { label: 'Payment status', value: <DashboardStatus tone={row.status === 'paid' ? 'success' : row.status === 'pending' ? 'warning' : row.status === 'failed' ? 'danger' : 'neutral'}>
        {labelize(row.status)}
      </DashboardStatus> },
      { label: 'Amount', value: moneyLabel(row.amount, row.currency) },
      { label: 'Payment date', value: presentationDate(row.paymentDate) },
    ],
  }))} />;
}
