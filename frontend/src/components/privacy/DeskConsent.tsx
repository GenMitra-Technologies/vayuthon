import React, { useState, useEffect } from "react";
import ConsentFields from "./ConsentFields";
import { allChoices, type ConsentChoices } from "../../../../shared/consent";
export default function DeskConsent({
  apiBase,
  token,
}: {
  apiBase: string;
  token: string | null;
}) {
  const [members, setMembers] = useState<any[]>([]),
    [active, setActive] = useState<any>(null),
    [choices, setChoices] = useState<ConsentChoices>({}),
    [search, setSearch] = useState(""),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false), [idType, setIdType] = useState('signed-form');
  const headers = {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  };
  async function load() {
    const res = await fetch(`${apiBase}/api/consent/desk/members`, { headers });
    const d = await res.json();
    if (!res.ok) throw new Error(d.error || "Unable to load members");
    setMembers(d.members);
  }
  useEffect(() => {
    load().catch((e) => setError(e.message));
  }, [apiBase, token]);
  async function record() {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`${apiBase}/api/consent/desk/${active.id}`, {
        method: "POST",
        headers,
        body: JSON.stringify({ consents: allChoices(choices) }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Unable to record consent");
      setActive(null);
      setChoices({});
      setMessage("In-person consent recorded.");
      await load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function verifyParent(member: any, noPhotoSticker = false) { setBusy(true); try { const res=await fetch(`${apiBase}/api/consent/desk/${member.id}/guardian-verify`,{method:'POST',headers,body:JSON.stringify({idType,noPhotoSticker})}); const d=await res.json(); if(!res.ok) throw Error(d.error); setMessage(noPhotoSticker?'No-photo sticker recorded.':'Parent form and ID type recorded.'); await load(); } catch(e:any){setError(e.message)} finally{setBusy(false)} }
  return (
    <section className="neo-card">
      <h2>In-person member consent</h2>
      <p>
        Verify the member in person. Show this screen to the member and let them
        choose their own options.
      </p>
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      <label>
        Find member{" "}
        <input value={search} onChange={(e) => setSearch(e.target.value)} />
      </label>
      {members
        .filter(
          (m) =>
            m.confirmationStatus === "pending" &&
            `${m.name} ${m.email} ${m.teamId}`
              .toLowerCase()
              .includes(search.toLowerCase()),
        )
        .slice(0, 100)
        .map((m) => (
          <p key={m.id}>
            {m.name} · {m.college}{" "}
            <button
              type="button"
              onClick={() => {
                setActive(m);
                setChoices({});
                setMessage("");
              }}
            >
              Record in-person consent
            </button>
          </p>
        ))}
      <h3>Minors: parent form verification</h3><label>ID type only <select value={idType} onChange={e=>setIdType(e.target.value)}><option value="signed-form">Signed form</option><option value="aadhaar-card">Aadhaar card</option><option value="passport">Passport</option><option value="driving-licence">Driving licence</option><option value="voter-id">Voter ID</option></select></label>
      {members.filter(m=>m.ageCategory==='minor'&&!m.guardianVerifiedInPersonAt).map(m=><p key={`minor-${m.id}`}>{m.name} · <button type="button" disabled={busy} onClick={()=>verifyParent(m)}>Parent form received and ID seen</button>{' '}<button type="button" disabled={busy} onClick={()=>verifyParent(m,true)}>No-photo sticker</button></p>)}
      {active && (
        <div role="region" aria-label="Member chooses consent">
          <h3>{active.name}: your choices</h3>
          <ConsentFields value={choices} onChange={setChoices} />
          <button
            type="button"
            disabled={
              busy || !choices.event_processing || !choices.age_18_declaration
            }
            onClick={record}
          >
            Record these choices
          </button>{" "}
          <button type="button" onClick={() => setActive(null)}>
            Cancel
          </button>
        </div>
      )}
    </section>
  );
}
