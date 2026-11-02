export type PendingConduct = {
  id: string;
  revision: number;
  payload: Record<string, unknown>;
  queuedAt: number;
};
const prefix = "vayuthon_conduct_pending:";
export const queueKey = (actor: string, edition: string) =>
  prefix + edition + ":" + actor;
export function readPending(
  storage: Storage,
  key: string,
  now = Date.now(),
): PendingConduct[] {
  const raw = storage.getItem(key);
  if (!raw) return [];
  const rows = JSON.parse(raw);
  if (!Array.isArray(rows)) throw Error("Invalid pending submission storage");
  const current = rows.filter(
    (r) =>
      r &&
      typeof r.id === "string" &&
      typeof r.queuedAt === "number" &&
      now - r.queuedAt < 12 * 60 * 60 * 1000,
  );
  storage.setItem(key, JSON.stringify(current));
  return current;
}
export function addPending(storage: Storage, key: string, row: PendingConduct) {
  const rows = readPending(storage, key);
  if (!rows.some((r) => r.id === row.id)) rows.push(row);
  if (rows.length > 100)
    throw Error("Pending queue is full. Retry before recording more marks.");
  storage.setItem(key, JSON.stringify(rows));
  return rows;
}
export function clearConductQueues(storage: Storage) {
  for (let i = storage.length - 1; i >= 0; i--) {
    const key = storage.key(i);
    if (key?.startsWith(prefix)) storage.removeItem(key);
  }
}
export async function flushPending(
  storage: Storage,
  key: string,
  send: (row: PendingConduct) => Promise<void>,
) {
  for (const row of readPending(storage, key)) {
    await send(row);
    const latest = readPending(storage, key).filter((r) => r.id !== row.id);
    storage.setItem(key, JSON.stringify(latest));
  }
  return readPending(storage, key);
}
