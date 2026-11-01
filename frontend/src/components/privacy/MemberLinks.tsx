import React, { useState, useEffect } from "react";
export default function MemberLinks({
  teamId,
  apiBase,
  token,
  initialLinks = [],
}: {
  teamId?: string;
  apiBase: string;
  token?: string | null;
  initialLinks?: any[];
}) {
  const [members, setMembers] = useState<any[]>(
    initialLinks.map((m) => ({ ...m, id: m.participantId })),
  );
  const [links, setLinks] = useState<Record<string, string>>(
    Object.fromEntries(
      initialLinks
        .filter((m) => m.token)
        .map((m) => [m.participantId, m.token]),
    ),
  );
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const headers = { Authorization: `Bearer ${token}` };
  async function refresh() {
    if (!teamId || !token) return;
    const res = await fetch(`${apiBase}/api/consent/team/${teamId}`, {
      headers,
    });
    const data = await res.json();
    if (!res.ok)
      throw new Error(data.error || "Unable to load confirmation status");
    setMembers(data.members);
  }
  useEffect(() => {
    refresh().catch((e) => setError(e.message));
  }, [teamId, token]);
  async function generate(id: string) {
    setError("");
    setBusy(true);
    try {
      const res = await fetch(`${apiBase}/api/consent/members/${id}/link`, {
        method: "POST",
        headers,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to generate link");
      setLinks((v) => ({ ...v, [id]: data.link.token }));
      await refresh();
      setMessage("New link generated. Previous link no longer works.");
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  const url = (raw: string) => `${window.location.origin}/confirm/${raw}`;
  return (
    <section className="neo-card">
      <h3>Member consent confirmations</h3>
      <p>
        Each member must open their own link and agree for themselves. Do not
        confirm for others.
      </p>
      <p>
        {members.filter((m) => m.confirmationStatus === "confirmed").length} of{" "}
        {members.length} members confirmed
      </p>
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      {members.map((m) => (
        <article key={m.id} style={{ margin: "12px 0" }}>
          <strong>{m.name}</strong>{" "}
          <span>
            {m.confirmationStatus === "confirmed" ? "Confirmed" : "Pending"}
          </span>
          {m.confirmationStatus !== "confirmed" && (
            <div>
              <button
                type="button"
                disabled={!links[m.id] || busy}
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(url(links[m.id]));
                    setMessage("Link copied.");
                  } catch {
                    setError(
                      "Clipboard unavailable. Generate and share using WhatsApp.",
                    );
                  }
                }}
              >
                Copy link
              </button>{" "}
              {links[m.id] && (
                <a
                  href={`https://wa.me/?text=${encodeURIComponent("Please confirm your own VAYUTHON registration and privacy choices: " + url(links[m.id]))}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Share on WhatsApp
                </a>
              )}{" "}
              {token && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => generate(m.id)}
                >
                  Generate new link
                </button>
              )}
            </div>
          )}
        </article>
      ))}
      {token && (
        <button
          type="button"
          onClick={() => refresh().catch((e) => setError(e.message))}
        >
          Refresh confirmations
        </button>
      )}
      {!token && (
        <p>
          Keep these links now. Sign in as captain to generate replacements
          later.
        </p>
      )}
    </section>
  );
}
