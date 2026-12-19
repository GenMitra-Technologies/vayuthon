import { useRef, useState } from 'react';
import ModalPortal from '../ModalPortal';

type Builder = {
  id: string;
  name: string;
  teamName: string;
  squadCode: string | null;
  checkedInAt: string | null;
};

export default function VolunteerNoQrCheckIn({ apiBase, token }: { apiBase: string; token: string }) {
  const [open, setOpen] = useState(false);
  const [roster, setRoster] = useState<Builder[] | null>(null);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<Builder | null>(null);
  const [age, setAge] = useState('');
  const [idChecked, setIdChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const inFlight = useRef(false);
  const auth = { Authorization: `Bearer ${token}` };

  async function loadRoster() {
    if (inFlight.current) return;
    inFlight.current = true;
    setOpen(true);
    setBusy(true);
    setError('');
    try {
      const res = await fetch(`${apiBase}/api/volunteer/no-qr/roster`, { headers: auth });
      const data = await res.json();
      if (!res.ok || !data.success || !Array.isArray(data.participants)) throw new Error();
      setRoster(data.participants);
    } catch {
      setError('Could not load the check-in roster. Try again.');
    } finally {
      setBusy(false);
      inFlight.current = false;
    }
  }

  async function confirmArrival() {
    if (!selected || !idChecked || !age || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await fetch(`${apiBase}/api/volunteer/no-qr/${encodeURIComponent(selected.id)}`, {
        method: 'POST',
        headers: { ...auth, 'Content-Type': 'application/json' },
        body: JSON.stringify({ photoIdChecked: true, verifiedAge: age }),
      });
      const data = await res.json();
      if (!res.ok || !data.success || !data.checkedInAt) {
        setError(data.error || 'Could not confirm check-in. Retry before admitting.');
        return;
      }
      setRoster(rows => rows?.map(row => row.id === selected.id ? { ...row, checkedInAt: data.checkedInAt } : row) ?? null);
      setNotice(`Check-in recorded for ${selected.name}.${data.confirmationStatus === 'confirmed' ? '' : ' Consent is pending; send the participant to Desk Consent.'}`);
      setSelected(null);
    } catch {
      setError('Could not confirm the result. Retry before admitting.');
    } finally {
      setBusy(false);
      inFlight.current = false;
    }
  }

  const term = search.trim().toLowerCase();
  const matches = term.length >= 2 ? roster?.filter(row => [row.name, row.teamName, row.squadCode]
    .some(value => value?.toLowerCase().includes(term))) ?? [] : [];

  return (
    <div style={{ marginTop: 16 }}>
      <button type="button" className="btn-builder-white" aria-expanded={open} disabled={busy}
        onClick={() => {
          if (open) return setOpen(false);
          if (roster) return setOpen(true);
          void loadRoster();
        }}>{open ? 'Hide no-QR check-in' : 'Check in without a QR'}</button>
      {open && <section aria-label="Check in without a QR" style={{ display: 'grid', gap: 10, padding: 12, marginTop: 10, border: '1px solid #CBD5E1', borderRadius: 8 }}>
        {!roster && busy && <p role="status">Loading check-in roster…</p>}
        {!roster && error && <><p role="alert">{error}</p><button type="button" className="btn-builder-white" onClick={() => void loadRoster()}>Retry</button></>}
        {roster && <>
          <label className="form-label" style={{ display: 'grid', gap: 6 }}>Search builder by name, squad, or squad ID
            <input className="form-input" type="search" value={search} onChange={e => setSearch(e.target.value)} style={{ width: '100%' }} />
          </label>
          {notice && <p role="status">{notice}</p>}
          {term.length >= 2 && !matches.length && <p>No matching builders in confirmed squads. Send payment or eligibility issues to the Onboarder desk.</p>}
          {matches.slice(0, 20).map(row => <div key={row.id} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '8px 0', borderTop: '1px solid #E2E8F0' }}>
            <span><strong>{row.name}</strong> · {row.teamName}{row.squadCode ? ` · ${row.squadCode}` : ''}</span>
            {row.checkedInAt ? <span>Already checked in</span> : <button type="button" className="btn-builder-white" disabled={busy}
              aria-label={`Check in ${row.name} from ${row.teamName}`}
              onClick={() => { setSelected(row); setAge(''); setIdChecked(false); setError(''); }}>Check in</button>}
          </div>)}
          {matches.length > 20 && <p>Showing the first 20 matches. Refine your search.</p>}
        </>}
      </section>}
      <ModalPortal isOpen={Boolean(selected)} onClose={() => { if (!busy) setSelected(null); }} ariaLabel="Confirm in-person check-in" maxWidth="480px">
        <form onSubmit={event => { event.preventDefault(); void confirmArrival(); }} style={{ display: 'grid', gap: 14, padding: 18 }}>
          <h2 style={{ margin: 0 }}>Check in {selected?.name}</h2>
          <p>{selected?.teamName}{selected?.squadCode ? ` · ${selected.squadCode}` : ''}</p>
          <label><input type="checkbox" checked={idChecked} disabled={busy} onChange={e => setIdChecked(e.target.checked)} /> I matched the builder’s photo ID to this registration.</label>
          <label className="form-label" style={{ display: 'grid', gap: 6 }}>Verified age
            <select className="form-input" value={age} disabled={busy} onChange={e => setAge(e.target.value)}>
              <option value="">Select age group</option>
              <option value="adult">18 or older</option>
              <option value="minor">13–17 (guardian approval required)</option>
            </select>
          </label>
          {error && <p role="alert">{error}</p>}
          <button type="submit" className="btn-builder" disabled={!idChecked || !age || busy}>{busy ? 'Recording…' : 'Confirm check-in'}</button>
        </form>
      </ModalPortal>
    </div>
  );
}
