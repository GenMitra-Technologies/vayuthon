import React, { useEffect, useState } from "react";
import ConsentFields from "./ConsentFields";
import { allChoices, type ConsentChoices } from "../../../../shared/consent";
export default function MemberConfirmation() {
  const [token, setToken] = useState("");
  const [member, setMember] = useState<any>(null);
  const [choices, setChoices] = useState<ConsentChoices>({});
  const [digits, setDigits] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(true);
  const api =
    import.meta.env.PUBLIC_API_URL || "https://vayuthonapi.genmitra.com";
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
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`${api}/api/consent/confirm/${token}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          verification: digits,
          consents: allChoices(choices),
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
  return (
    <section
      className="neo-card"
      style={{ maxWidth: 760, margin: "32px auto", padding: 24 }}
    >
      <h1>Confirm your VAYUTHON registration</h1>
      {loading && <p role="status">Loading…</p>}
      {error && <p role="alert">{error}</p>}
      {done ? (
        <p role="status">
          Your registration and privacy choices are confirmed. You can change
          your choices in My Privacy after creating an account or signing in
          with your registered email.
        </p>
      ) : (
        member && (
          <form onSubmit={submit}>
            <p>
              Hello {member.firstName}, {member.college}. Choose for yourself.
            </p>
            <label>
              Last 4 digits of your registered phone number{" "}
              <input
                inputMode="numeric"
                pattern="[0-9]{4}"
                minLength={4}
                maxLength={4}
                required
                value={digits}
                onChange={(e) => setDigits(e.target.value.replace(/\D/g, ""))}
                autoComplete="off"
              />
            </label>
            <ConsentFields value={choices} onChange={setChoices} />
            <p>Players aged 13-17 are welcome. Each player under 18 must bring a signed parent form to the event (<a href="/parent-form" target="_blank" rel="noreferrer">download</a>). Players under 13 cannot join.</p>
            <button disabled={loading} type="submit">
              Confirm my consent
            </button>
          </form>
        )
      )}
    </section>
  );
}
