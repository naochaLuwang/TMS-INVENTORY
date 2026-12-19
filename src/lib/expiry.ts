export type ExpiryBand =
  "expired" | "days30" | "days90" | "days180" | "healthy";

export const EXPIRY_BAND_LABELS: Record<ExpiryBand, string> = {
  expired: "Expired",
  days30: "Within 30 days",
  days90: "Within 90 days",
  days180: "Within 180 days",
  healthy: "Healthy",
};

/** Today's date in Asia/Kolkata as YYYY-MM-DD, matching the database. */
export function istToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** Whole days from today until the expiry date (negative when expired). */
export function daysUntilExpiry(expiryDate: string, today: string): number {
  const expiry = Date.parse(`${expiryDate}T00:00:00Z`);
  const base = Date.parse(`${today}T00:00:00Z`);
  if (Number.isNaN(expiry) || Number.isNaN(base)) return 0;
  return Math.round((expiry - base) / 86_400_000);
}

export function expiryBand(daysLeft: number): ExpiryBand {
  if (daysLeft < 0) return "expired";
  if (daysLeft <= 30) return "days30";
  if (daysLeft <= 90) return "days90";
  if (daysLeft <= 180) return "days180";
  return "healthy";
}
