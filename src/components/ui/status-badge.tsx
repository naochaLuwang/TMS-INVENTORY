import { formatLabel } from "@/lib/format";

type Tone = "neutral" | "info" | "success" | "warning" | "danger" | "accent";

const tones: Record<string, Tone> = {
  // shared document states
  draft: "neutral",
  open: "neutral",
  reserved: "info",
  requested: "info",
  submitted: "info",
  approved: "success",
  confirmed: "info",
  ordered: "info",
  picking: "info",
  packed: "info",
  dispatched: "info",
  in_transit: "info",
  shipped: "info",
  out_for_delivery: "info",
  ready_for_pickup: "info",
  delivered: "success",
  picked_up: "success",
  failed_delivery: "danger",
  no_show: "warning",
  received: "success",
  posted: "success",
  closed: "neutral",
  completed: "success",
  active: "success",
  inactive: "neutral",
  archived: "neutral",
  frozen: "warning",
  resolved: "success",
  failed: "danger",
  paid: "success",
  unpaid: "warning",
  partially_paid: "warning",
  cod: "warning",
  refunded: "neutral",
  draft_receipt: "warning",
  partially_received: "warning",
  pending_approval: "warning",
  pending: "warning",
  review: "warning",
  counting: "warning",
  rejected: "danger",
  cancelled: "danger",
  expired: "danger",
  quarantined: "danger",
  expiring: "warning",
  healthy: "success",
  discrepancy: "danger",
};

const toneClasses: Record<Tone, string> = {
  neutral: "border-border-strong/60 bg-surface-muted text-muted-foreground",
  info: "border-info/25 bg-info-soft text-info",
  success: "border-success/25 bg-success-soft text-success",
  warning: "border-warning/25 bg-warning-soft text-warning",
  danger: "border-danger/25 bg-danger-soft text-danger",
  accent: "border-accent/25 bg-accent-soft text-accent-foreground",
};

function titleCase(value: string) {
  return formatLabel(value)
    .split(" ")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

export function StatusBadge({
  status,
  label,
  withDot = true,
}: {
  status: string;
  label?: string;
  withDot?: boolean;
}) {
  const tone = tones[status] ?? "neutral";

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ${toneClasses[tone]}`}
    >
      {withDot ? (
        <span className="size-1.5 rounded-full bg-current" aria-hidden />
      ) : null}
      {label ?? titleCase(status)}
    </span>
  );
}
