import React, { useEffect, useState } from "react";
export default function AdminConsentPanel({
  token,
}: {
  token?: string | null;
}) {
  const [members, setMembers] = useState<any[]>([]),
    [pending, setPending] = useState<Record<string, number>>({}),
    [filter, setFilter] = useState(""),
    [error, setError] = useState(""),
    [link, setLink] = useState(""), [report, setReport] = useState<any>(null);
  const api =
    import.meta.env.PUBLIC_API_URL || "https://vayuthonapi.genmitra.com";
  const headers = { Authorization: `Bearer ${token}` };
  async function load() {
    const res = await fetch(
      `${api}/api/admin/consent/members?status=${filter}`,
      { headers },
    );
    const d = await res.json();
    if (!res.ok) throw new Error(d.error || "Unable to load confirmations");
    setMembers(d.members);
    setPending(d.pendingByTeam);
    setReport(d.minorReport);
  }
  useEffect(() => {
    load().catch((e) => setError(e.message));
  }, [filter, token]);
  async function regenerate(id: string) {
    setError("");
    setLink("");
    try {
      const res = await fetch(`${api}/api/admin/consent/members/${id}/link`, {
        method: "POST",
        headers,
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Unable to generate link");
      setLink(`${window.location.origin}/${d.guardian ? 'guardian' : 'confirm'}/${d.link.token}`);
    } catch (e: any) {
      setError(e.message);
    }
  }
  return (
    <section className="neo-card">
      <h3>Participant consent confirmations</h3>
      <label>
        Filter{" "}
        <select value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="">All</option>
          <option value="pending">Pending</option>
          <option value="confirmed">Confirmed</option>
          <option value="flagged">Flagged</option>
          <option value="minors">Minors</option><option value="guardian_pending">Guardian pending</option><option value="not_verified">Not verified</option>
        </select>
      </label>{" "}
      <button
        type="button"
        onClick={() => load().catch((e) => setError(e.message))}
      >
        Refresh
      </button>
      {error && <p role="alert">{error}</p>}
      {report && <p>Minors: {report.minors} · Guardian confirmed: {report.guardianConfirmed} · In-person verified: {report.inPersonVerified}</p>}
      {link && (
        <p role="status">
          Share this replacement only with the verified member:{" "}
          <input
            readOnly
            value={link}
            aria-label="Replacement confirmation link"
          />
          <button
            type="button"
            onClick={() =>
              navigator.clipboard
                .writeText(link)
                .catch(() => setError("Clipboard unavailable; copy the field."))
            }
          >
            Copy link
          </button>
        </p>
      )}
      {members.map((m) => (
        <article key={m.id}>
          <p>
            <strong>{m.name}</strong> · {m.email} · {m.confirmationStatus}{" "}
            {m.sameDeviceAsCaptain && (
              <span>
                Flagged: same network and browser as captain (review signal
                only)
              </span>
            )}
          </p>
          <p>
            Squad {m.teamId}: {pending[m.teamId] || 0} pending
          </p>
          {m.ageCategory === 'minor' && <p>Minor · guardian {m.guardianConfirmationStatus} · in-person verified: {m.guardianVerifiedInPersonAt ? 'yes' : 'no'}</p>}
          {m.confirmationStatus === "pending" && (
            <button type="button" onClick={() => regenerate(m.id)}>
              Regenerate link
            </button>
          )}
        </article>
      ))}
      {!members.length && <p>No members match this filter.</p>}
    </section>
  );
}
