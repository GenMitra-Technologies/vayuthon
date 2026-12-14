import DashboardLoader from '../dashboard/DashboardLoader';
import { useState, useEffect } from "react";
import ConsentFields from "./ConsentFields";
import { allChoices, type ConsentChoices } from "../../../../shared/consent";
export default function MyPrivacy({
  apiBase,
  token,
}: {
  apiBase: string;
  token?: string | null;
}) {
  const [participant, setParticipant] = useState<any>(null);
  const [choices, setChoices] = useState<ConsentChoices>({});
  const [dates, setDates] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [readError, setReadError] = useState("");
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [loadedSession, setLoadedSession] = useState<{ apiBase: string; token: string } | null>(null);
  const ready = Boolean(token && loadedSession?.token === token && loadedSession?.apiBase === apiBase);
  const headers = {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  };

  async function load(signal?: AbortSignal) {
    if (!token) throw new Error("Sign in again to load your privacy choices.");
    const res = await fetch(`${apiBase}/api/privacy/consent`, { headers, signal });
    const data = await res.json();
    if (!res.ok || !data.success || !data.consents || typeof data.consents !== "object" || Array.isArray(data.consents))
      throw new Error(data.error || "Unable to load privacy choices.");
    if (signal?.aborted) return;
    const rows = Object.entries(data.consents);
    setChoices(Object.fromEntries(rows.map(([purpose, row]: [string, any]) => [purpose, row.granted])));
    setDates(Object.fromEntries(rows.map(([purpose, row]: [string, any]) => [purpose, row.changedAt])));
    setParticipant(data.participant);
    setLoadedSession({ apiBase, token });
  }

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setReadError("");
    setLoadedSession(null);
    setError("");
    load(controller.signal)
      .catch(() => {
        if (!controller.signal.aborted) setReadError("Could not load your privacy choices. Try again before making changes.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [token, apiBase, refreshVersion]);

  async function update(confirmMembership: boolean) {
    if (!ready || loading) return;
    setError("");
    setMessage("");
    setLoading(true);
    const path = confirmMembership ? "/api/consent/self" : "/api/privacy/consent";
    const failed = confirmMembership ? "Unable to confirm your membership" : "Unable to save choices";
    try {
      const selfChoices: ConsentChoices = allChoices(choices);
      delete selfChoices.guardian_consent_participation;
      const res = await fetch(`${apiBase}${path}`, {
        method: "POST",
        headers,
        body: JSON.stringify({ [confirmMembership ? "consents" : "purposes"]: selfChoices }),
      });
      const data = await res.json();
      if (!res.ok || data.success === false) throw new Error(data.error || failed);
      setMessage(confirmMembership ? "Your own membership is confirmed." : "Your privacy choices have been saved.");
      setLoadedSession(null);
      try {
        await load();
      } catch {
        setReadError("Your changes were recorded, but the updated choices could not be loaded. Try again.");
      }
    } catch (e: any) {
      setError(e.message || failed);
    } finally {
      setLoading(false);
    }
  }
  return (
    <section className="privacy-workspace" aria-labelledby="my-privacy">
      <span className="privacy-kicker">// YOUR CHOICES</span>
      <h2 className="privacy-title" id="my-privacy">My Privacy</h2>
      {ready && participant && (
        <p className="privacy-copy">
          Your team confirmation:{" "}
          <strong>{participant.confirmationStatus}</strong>
        </p>
      )}
      {ready && participant?.ageCategory === "minor" && participant.confirmationStatus === "pending" && (
        <p className="privacy-status" role="status">
          Participants under 18 can’t self-confirm membership online. Please ask your squad captain for your member confirmation link; parent or guardian permission is recorded at the Onboarder desk.
        </p>
      )}
      {ready && participant?.confirmationStatus === "pending" && participant?.ageCategory !== "minor" && (
        <button
          className="btn-builder-white privacy-button"
          type="button"
          disabled={
            loading || !choices.event_processing || !choices.age_18_declaration
          }
          onClick={() => void update(true)}
        >
          Confirm my own membership
        </button>
      )}
      <p className="privacy-copy">
        You can withdraw any choice. Event processing is needed for
        participation beyond essential operations.
      </p>
      {error && <p className="privacy-status" role="alert">{error}</p>}
      {message && <p className="privacy-status" role="status">{message}</p>}
      {readError && (
        <>
          <p className="privacy-status" role="alert">{readError}</p>
          <button type="button" className="btn-builder-white privacy-button" disabled={loading}
            onClick={() => setRefreshVersion(version => version + 1)}>Try again</button>
        </>
      )}
      {loading ? (
        <DashboardLoader>Loading privacy choices…</DashboardLoader>
      ) : ready ? (
        <>
          <ConsentFields
            value={choices}
            onChange={setChoices}
            required={false}
            dates={dates}
          />
          <button className="btn-builder-orange privacy-button privacy-button--primary" type="button" onClick={() => void update(false)}>
            Save privacy choices
          </button>
        </>
      ) : null}
    </section>
  );
}
