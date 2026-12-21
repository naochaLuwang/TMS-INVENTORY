import { appendWindowParams, type ReportWindow } from "@/lib/date-range";

export type DashboardTab = "overview" | "sales" | "inventory";

export const ACTIVE_TRANSFER_STATUSES = [
  "draft",
  "requested",
  "approved",
  "picking",
  "packed",
  "reserved",
  "in_transit",
  "partially_received",
];

/**
 * Internal moves exist twice in the ledger (out of the source, into transit,
 * out of transit, into the destination) but do not change owned stock.
 */
export const INTERNAL_MOVEMENT_TYPES = new Set([
  "transfer_dispatch",
  "transfer_receipt",
  "transfer_reject",
  "conversion",
]);

export const IN_TRANSIT_LOCATION_CODE = "IN-TRANSIT";
export const STALLED_TRANSFER_DAYS = 3;

export function qty(value: number) {
  return value.toLocaleString("en-IN");
}

export function daysUntil(date: string, today: string) {
  return Math.round(
    (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) /
      86_400_000,
  );
}

export function daysSince(value: string, now: Date) {
  return Math.floor((now.getTime() - Date.parse(value)) / 86_400_000);
}

export type Insight = {
  key: string;
  tone: "danger" | "warning" | "info";
  title: string;
  detail: string;
  href?: string;
  hrefLabel?: string;
};

export function parseDashboardTab(
  value: string | string[] | undefined,
): DashboardTab {
  const raw = Array.isArray(value) ? value[0] : value;
  if (raw === "sales" || raw === "inventory") return raw;
  return "overview";
}

export function dashboardHref(opts: {
  window: ReportWindow;
  locationId?: string | null;
  tab?: DashboardTab;
}) {
  const params = appendWindowParams(new URLSearchParams(), opts.window);
  if (opts.locationId) params.set("loc", opts.locationId);
  if (opts.tab && opts.tab !== "overview") params.set("tab", opts.tab);
  return `/dashboard?${params.toString()}`;
}

export function reportHref(
  path: string,
  window: ReportWindow,
  locationId?: string | null,
) {
  const params = appendWindowParams(new URLSearchParams(), window);
  if (locationId) params.set("loc", locationId);
  return `${path}?${params.toString()}`;
}
