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
  return (
    <section aria-labelledby="my-privacy">
      <h2 id="my-privacy">My Privacy</h2>
      <p>
        You can withdraw any choice. Event processing is needed for
        participation beyond essential operations.
      </p>
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      {loading ? (
        <p>Loading privacy choices…</p>
      ) : (
        <>
          <ConsentFields
            value={choices}
            onChange={setChoices}
            required={false}
            dates={dates}
          />
          <button type="button" onClick={save}>
            Save privacy choices
          </button>
        </>
      )}
    </section>
  );
}
