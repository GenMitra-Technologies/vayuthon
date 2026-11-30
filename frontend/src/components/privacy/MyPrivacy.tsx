import DashboardLoader from '../dashboard/DashboardLoader';
import React, { useState, useEffect } from "react";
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
  const headers = {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  };
  async function load() {
    const res = await fetch(`${apiBase}/api/privacy/consent`, { headers });
    const data = await res.json();
    if (!res.ok)
      throw new Error(data.error || "Unable to load privacy choices");
    setParticipant(data.participant);
    setChoices(
      Object.fromEntries(
        Object.entries(data.consents).map(([p, r]: [string, any]) => [
          p,
          r.granted,
        ]),
      ),
    );
    setDates(
      Object.fromEntries(
        Object.entries(data.consents).map(([p, r]: [string, any]) => [
          p,
          r.changedAt,
        ]),
      ),
    );
  }
  useEffect(() => {
    load()
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [token, apiBase]);
  async function save() {
    setError("");
    setMessage("");
    setLoading(true);
    try {
      const res = await fetch(`${apiBase}/api/privacy/consent`, {
        method: "POST",
        headers,
        body: JSON.stringify({ purposes: allChoices(choices) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to save choices");
      await load();
      setMessage("Your privacy choices have been saved.");
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }
  async function confirmSelf() {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`${apiBase}/api/consent/self`, {
        method: "POST",
        headers,
        body: JSON.stringify({ consents: allChoices(choices) }),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.error || "Unable to confirm your membership");
      await load();
      setMessage("Your own membership is confirmed.");
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }
  return (
    <section className="privacy-workspace" aria-labelledby="my-privacy">
      <span className="privacy-kicker">// YOUR CHOICES</span>
      <h2 className="privacy-title" id="my-privacy">My Privacy</h2>
      {participant && (
        <p className="privacy-copy">
          Your team confirmation:{" "}
          <strong>{participant.confirmationStatus}</strong>
        </p>
      )}
      {participant?.ageCategory === "minor" && participant.confirmationStatus === "pending" && (
        <p className="privacy-status" role="status">
          Participants under 18 can’t self-confirm membership online. Please ask your squad captain for your member confirmation link; parent or guardian permission is recorded at the Onboarder desk.
        </p>
      )}
      {participant?.confirmationStatus === "pending" && participant?.ageCategory !== "minor" && (
        <button
          className="btn-builder-white privacy-button"
          type="button"
          disabled={
            loading || !choices.event_processing || !choices.age_18_declaration
          }
          onClick={confirmSelf}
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
      {loading ? (
        <DashboardLoader>Loading privacy choices…</DashboardLoader>
      ) : (
        <>
          <ConsentFields
            value={choices}
            onChange={setChoices}
            required={false}
            dates={dates}
          />
          <button className="btn-builder-orange privacy-button privacy-button--primary" type="button" onClick={save}>
            Save privacy choices
          </button>
        </>
      )}
    </section>
  );
}
