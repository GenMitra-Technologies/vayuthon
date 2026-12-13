import { useEffect, useState } from 'react';
import './list-pagination.css';

export function useListPagination<T>(records: readonly T[], resetKey = '', pageSize = 20) {
  const pageCount = Math.max(1, Math.ceil(records.length / pageSize));
  const [cursor, setCursor] = useState({ resetKey, page: 1 });
  const page = cursor.resetKey === resetKey ? Math.min(cursor.page, pageCount) : 1;
  // A filter change resets to page one. A refreshed result set that has shrunk
  // cannot leave the list on an empty page or jump back when it grows again.
  useEffect(() => {
    setCursor(current => {
      const next = current.resetKey === resetKey ? Math.min(current.page, pageCount) : 1;
      return current.resetKey === resetKey && current.page === next ? current : { resetKey, page: next };
    });
  }, [resetKey, pageCount]);
  const start = (page - 1) * pageSize;
  return {
    items: records.slice(start, start + pageSize),
    page, pageCount,
    from: start + 1,
    to: Math.min(records.length, start + pageSize),
    total: records.length,
    goTo: (next: number) => setCursor({ resetKey, page: Math.max(1, Math.min(next, pageCount)) }),
  };
}

export default function ListPagination({ label, pagination, disabled }: {
  label: string;
  pagination: Omit<ReturnType<typeof useListPagination>, 'items'>;
  disabled?: boolean;
}) {
  const { page, pageCount, from, to, total, goTo } = pagination;
  if (pageCount === 1) return null;
  return <nav className="list-pagination" aria-label={label + ' pagination'}>
    <p role="status" aria-live="polite">Showing {from}–{to} of {total}</p>
    <div className="list-pagination__controls">
      <button className="btn-builder-white" type="button" disabled={disabled || page === 1} onClick={() => goTo(page - 1)}>Previous</button>
      <span>Page {page} of {pageCount}</span>
      <button className="btn-builder-white" type="button" disabled={disabled || page === pageCount} onClick={() => goTo(page + 1)}>Next</button>
    </div>
  </nav>;
}
