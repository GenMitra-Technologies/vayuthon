// The header and banner ask for the same audience-filtered notices.
// Share only an in-flight request for the exact same API and session.
const inFlight = new Map<string, Promise<Response>>();

export async function readDashboardAnnouncements(apiBase: string, token: string): Promise<Response> {
  const url = `${apiBase.replace(/\/+$/, '')}/api/content/dashboard-announcements`;
  const key = JSON.stringify([url, token]);
  let pending = inFlight.get(key);
  if (!pending) {
    pending = fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(8000),
    }).finally(() => inFlight.delete(key));
    inFlight.set(key, pending);
  }
  return (await pending).clone();
}
