import { resolveApiBase } from '../../utils/api-base';
import React, { useEffect, useState } from "react";
import ConsentModal from "./ConsentModal";
import "./privacy.css";
export default function MemberConfirmation() {
  const [token, setToken] = useState("");
  const [member, setMember] = useState<any>(null);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [loading, setLoading] = useState(true);
  const api = resolveApiBase();
  useEffect(() => {
    const raw = window.location.pathname.split("/").filter(Boolean)[1] || "";
    setToken(raw);
    window.history.replaceState(null, "", "/confirm/member/");
    fetch(`${api}/api/consent/confirm/${encodeURIComponent(raw)}`, {
      cache: "no-store",
    })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok)
          throw new Error(data.error || "Ask your captain for a new link.");
        setMember(data);
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);
  async function submit(optionalOpportunities: boolean) {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`${api}/api/consent/confirm/${token}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          consents: {
            event_processing: true,
            college_sharing: true,
            event_media: true,
            ...(optionalOpportunities ? {
              career_opportunities: true,
              study_abroad_partners: true,
            } : {}),
          },
        }),
      });
      const data = await res.json();
      if (!res.ok)
        throw new Error(
          data.error || "Unable to confirm. Ask your captain for a new link.",
        );
      setDone(true);
      setToken("");
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }
  if (dismissed) {
    return (
      <section className="privacy-surface privacy-panel" style={{ maxWidth: 680, margin: "32px auto" }}>
        <p className="privacy-copy" role="status">No problem. You can still take part. Open your link again any time to confirm.</p>
      </section>
    );
  }
  return (
    <section
      className="privacy-surface privacy-panel"
      style={{ maxWidth: 680, margin: "32px auto" }}
    >
      <span className="privacy-kicker">Registration confirmation</span>
      <h1 className="privacy-title">Confirm your VAYUTHON registration</h1>
      {loading && <p className="privacy-status" role="status">Loading…</p>}
      {error && <p className="privacy-status" role="alert">{error}</p>}
      {done ? (
        <p className="privacy-status" role="status">
          Your registration and privacy choices are confirmed. You can change
          your choices in My Privacy after creating an account or signing in
          with your registered email.
        </p>
      ) : (
        member && (
          <div>
            <p className="privacy-copy">
              Hello {member.firstName}, {member.college}. Choose for yourself.
            </p>
            <ConsentModal variant="member" optionalSharingUnavailable={member.ageCategory === "minor"} onCancel={() => setDismissed(true)} onAgree={({optionalOpportunities}) => submit(optionalOpportunities)} />
          </div>
        )
      )}
    </section>
  );
}
