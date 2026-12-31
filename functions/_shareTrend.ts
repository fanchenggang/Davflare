// Fixed-width slots keep public counter updates byte-neutral in R2. Upgrade
// existing links on the owner's next settings save, never on anonymous reads.
type Slot = { date: string; views: string; downloads: string };
const zero = "000000000000000";
export function emptyTrend(): Slot[] {
  return Array.from({ length: 7 }, () => ({ date: "0000-00-00", views: zero, downloads: zero }));
}
export function recordTrend(trend: Slot[] | undefined, field: "views" | "downloads", time = Date.now()) {
  if (!Array.isArray(trend) || trend.length !== 7) return;
  const index = Math.floor(time / 86400000) % 7;
  const date = new Date(time).toISOString().slice(0, 10);
  if (trend[index].date !== date) trend[index] = { date, views: zero, downloads: zero };
  const slot = trend[index];
  slot[field] = String(Number(slot[field]) + 1).padStart(15, "0");
}
export function readTrend(trend: unknown, time = Date.now()) {
  if (!Array.isArray(trend) || trend.length !== 7) return undefined;
  return Array.from({ length: 7 }, (_, i) => {
    const date = new Date(time - (6 - i) * 86400000).toISOString().slice(0, 10);
    const slot = trend.find((s) => s?.date === date);
    return { date, views: Number(slot?.views) || 0, downloads: Number(slot?.downloads) || 0 };
  });
}
