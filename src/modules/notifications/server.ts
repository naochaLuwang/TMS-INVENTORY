import "server-only";

import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth/session";
import { getViewer } from "@/lib/auth/viewer";
import { fromDbError } from "@/lib/errors/app-error";

export type NotificationRow = {
  id: string;
  kind: string;
  title: string;
  body: string | null;
  href: string | null;
  readAt: string | null;
  createdAt: string;
};

export type LiveAlertItem = {
  id: string;
  category: string;
  title: string;
  detail: string;
  href: string;
  actionLabel: string;
  tone: "warning" | "info" | "danger";
};

/** The signed-in user's notifications, newest first. RLS scopes the rows. */
export async function listMyNotifications(): Promise<NotificationRow[]> {
  const user = await requireUser();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("notifications")
    .select("id, kind, title, body, href, read_at, created_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) throw fromDbError(error);

  return (data ?? []).map((row) => ({
    id: row.id,
    kind: row.kind,
    title: row.title,
    body: row.body,
    href: row.href,
    readAt: row.read_at,
    createdAt: row.created_at,
  }));
}

export async function getUnreadNotificationCount(): Promise<number> {
  const user = await requireUser();
  const supabase = await createClient();
  const { count, error } = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id)
    .is("read_at", null);

  if (error) return 0;
  return count ?? 0;
}

/**
 * Live pending approvals, in-transit receipts, and expiry alerts scoped to the
 * viewer's permissions and RLS-visible locations.
 */
export async function listLiveActionAlerts(): Promise<LiveAlertItem[]> {
  const viewer = await getViewer();
  const perms = new Set(viewer.permissions);
  const supabase = await createClient();
  const alerts: LiveAlertItem[] = [];

  const todayIst = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const in30Days = new Date(Date.now() + 30 * 86_400_000)
    .toISOString()
    .slice(0, 10);

  const [adjRes, convRes, countRes, trReqRes, trInRes, prRes, expRes] =
    await Promise.all([
      perms.has("inventory.adjust.approve")
        ? supabase
            .from("stock_adjustments")
            .select("id, adjustment_no, reason")
            .eq("status", "submitted")
            .order("created_at", { ascending: false })
            .limit(10)
        : Promise.resolve({ data: null }),
      perms.has("inventory.convert.approve")
        ? supabase
            .from("stock_conversions")
            .select("id, conversion_no, reason")
            .eq("status", "submitted")
            .order("created_at", { ascending: false })
            .limit(10)
        : Promise.resolve({ data: null }),
      perms.has("inventory.count.approve")
        ? supabase
            .from("stock_counts")
            .select("id, count_no")
            .eq("status", "submitted")
            .order("created_at", { ascending: false })
            .limit(10)
        : Promise.resolve({ data: null }),
      perms.has("transfer.approve")
        ? supabase
            .from("stock_transfers")
            .select("id, transfer_no")
            .eq("status", "requested")
            .order("created_at", { ascending: false })
            .limit(10)
        : Promise.resolve({ data: null }),
      perms.has("inventory.receive")
        ? supabase
            .from("stock_transfers")
            .select("id, transfer_no")
            .eq("status", "in_transit")
            .order("created_at", { ascending: false })
            .limit(10)
        : Promise.resolve({ data: null }),
      perms.has("procurement.approve")
        ? supabase
            .from("purchase_requisitions")
            .select("id, requisition_no")
            .eq("status", "submitted")
            .order("created_at", { ascending: false })
            .limit(10)
        : Promise.resolve({ data: null }),
      perms.has("inventory.read")
        ? supabase
            .from("inventory_balances")
            .select(
              "id, on_hand, batch:product_batches!inner(expiry_date, batch_number)",
            )
            .eq("classification", "sellable")
            .gt("on_hand", 0)
            .lte("batch.expiry_date", in30Days)
            .limit(5)
        : Promise.resolve({ data: null }),
    ]);

  for (const row of adjRes.data ?? []) {
    alerts.push({
      id: `adj:${row.id}`,
      category: "Approval",
      title: `Adjustment ${row.adjustment_no} needs approval`,
      detail: row.reason || "Submitted for review",
      href: `/stock/adjustments/${row.id}`,
      actionLabel: "Review",
      tone: "warning",
    });
  }
  for (const row of convRes.data ?? []) {
    alerts.push({
      id: `conv:${row.id}`,
      category: "Approval",
      title: `Conversion ${row.conversion_no} needs approval`,
      detail: row.reason || "Submitted for review",
      href: `/stock/conversions/${row.id}`,
      actionLabel: "Review",
      tone: "warning",
    });
  }
  for (const row of countRes.data ?? []) {
    alerts.push({
      id: `count:${row.id}`,
      category: "Approval",
      title: `Stock count ${row.count_no} needs approval`,
      detail: "Count submitted for variance review",
      href: `/stock/counts/${row.id}`,
      actionLabel: "Review",
      tone: "warning",
    });
  }
  for (const row of trReqRes.data ?? []) {
    alerts.push({
      id: `tr-req:${row.id}`,
      category: "Transfer",
      title: `Transfer ${row.transfer_no} requested`,
      detail: "Awaiting transfer approval",
      href: `/transfers/${row.id}`,
      actionLabel: "Review",
      tone: "info",
    });
  }
  for (const row of trInRes.data ?? []) {
    alerts.push({
      id: `tr-in:${row.id}`,
      category: "Transfer",
      title: `Transfer ${row.transfer_no} in transit`,
      detail: "Ready to receive at destination",
      href: `/transfers/${row.id}`,
      actionLabel: "Receive",
      tone: "info",
    });
  }
  for (const row of prRes.data ?? []) {
    alerts.push({
      id: `pr:${row.id}`,
      category: "Procurement",
      title: `Requisition ${row.requisition_no} needs approval`,
      detail: "Submitted for procurement approval",
      href: `/procurement/requisitions/${row.id}`,
      actionLabel: "Review",
      tone: "warning",
    });
  }
  const expRows = expRes.data ?? [];
  if (expRows.length > 0) {
    const expiredCount = expRows.filter((r) => {
      const b = Array.isArray(r.batch) ? r.batch[0] : r.batch;
      return b?.expiry_date && b.expiry_date < todayIst;
    }).length;
    alerts.push({
      id: "expiry-summary",
      category: "Expiry",
      title:
        expiredCount > 0
          ? "Expired & expiring stock detected"
          : "Stock expiring within 30 days",
      detail: "Review and quarantine or clear near-expiry batches.",
      href: "/stock/expiry",
      actionLabel: "Review",
      tone: expiredCount > 0 ? "danger" : "warning",
    });
  }

  return alerts;
}
