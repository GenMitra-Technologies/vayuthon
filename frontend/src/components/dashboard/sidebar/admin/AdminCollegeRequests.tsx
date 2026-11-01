import React, { useEffect, useState } from "react";
export default function AdminCollegeRequests({
  token,
}: {
  token?: string | null;
}) {
  const [rows, setRows] = useState<any[]>([]);
  const [error, setError] = useState("");
  const api =
    import.meta.env.PUBLIC_API_URL || "https://vayuthonapi.genmitra.com";
  async function load() {
    try {
      const response = await fetch(
        `${api}/api/admin/college-contact-requests`,
        { headers: { Authorization: `Bearer ${token}` } },
      );
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.error || "Unable to load requests");
      setRows(data.requests);
    } catch (e: any) {
      setError(e.message);
    }
  }
  useEffect(() => {
    if (token) void load();
  }, [token]);
  async function review(id: string, status: string) {
    setError("");
    const response = await fetch(
      `${api}/api/admin/college-contact-requests/${id}`,
      {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ status }),
      },
    );
    if (!response.ok) setError("Review failed. Refresh and try again.");
    else await load();
  }
  return (
    <section className="neo-card">
      <h3>College contact change requests</h3>
      {error && <p role="alert">{error}</p>}
      {!rows.length && <p>No requests.</p>}
      {rows.map((r) => (
        <article key={r.id}>
          <strong>{r.proposed_fields.collegeName}</strong>
          <p>
            {r.proposed_fields.coordinatorName} ·{" "}
            {r.proposed_fields.coordinatorEmail} ·{" "}
            {r.proposed_fields.coordinatorPhone}
          </p>
          <pre style={{ whiteSpace: "pre-wrap" }}>
            {JSON.stringify(r.proposed_fields, null, 2)}
          </pre>
          <p>{r.status}</p>
          {r.status === "pending" && (
            <>
              <button onClick={() => review(r.id, "approved")}>Approve</button>{" "}
              <button onClick={() => review(r.id, "rejected")}>Reject</button>
            </>
          )}
        </article>
      ))}
    </section>
  );
}
