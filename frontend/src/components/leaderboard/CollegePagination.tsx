interface Props {
  page: number;
  total: number;
  onChange: (page: number) => void;
  disabled?: boolean;
}

export default function CollegePagination({ page, total, onChange, disabled = false }: Props) {
  if (total === 0) return null;
  const pages = Math.max(1, Math.ceil(total / 10));
  return <nav className="college-pagination" aria-label="College pagination">
    <span aria-live="polite">{(page - 1) * 10 + 1}–{Math.min(page * 10, total)} of {total} colleges</span>
    <div>
      <button type="button" disabled={disabled || page <= 1} onClick={() => onChange(page - 1)}>← Previous</button>
      <span>Page {page} of {pages}</span>
      <button type="button" disabled={disabled || page >= pages} onClick={() => onChange(page + 1)}>Next →</button>
    </div>
  </nav>;
}
