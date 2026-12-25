import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import { requireCapability } from "@/lib/auth/viewer";

export type HoldMonitorRow = {
  id: string;
  externalOrderId: string;
  websiteOrderId: string | null;
  status: string;
  locationId: string;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type OutboxMonitorRow = {
  id: number;
  connection: string;
  eventType: string;
  aggregateId: string;
  status: string;
  attempts: number;
  lastError: string | null;
  nextAttemptAt: string;
  createdAt: string;
  sentAt: string | null;
};

export async function getOnlineSyncMonitor() {
  await requireCapability("pos.read");
  const admin = createAdminClient();

  const [holdsRes, outboxRes] = await Promise.all([
    admin
      .from("online_stock_holds")
      .select(
        "id, external_order_id, website_order_id, status, location_id, expires_at, created_at, updated_at",
      )
      .order("updated_at", { ascending: false })
      .limit(50),
    admin
      .from("integration_outbox")
      .select(
        "id, connection, event_type, aggregate_id, status, attempts, last_error, next_attempt_at, created_at, sent_at",
      )
      .order("id", { ascending: false })
      .limit(50),
  ]);

  const holds: HoldMonitorRow[] = (holdsRes.data ?? []).map((h) => ({
    id: h.id,
    externalOrderId: h.external_order_id,
    websiteOrderId:
      (h as { website_order_id?: string | null }).website_order_id ?? null,
    status: h.status,
    locationId: h.location_id,
    expiresAt: h.expires_at,
    createdAt: h.created_at,
    updatedAt: h.updated_at,
  }));

  const outbox: OutboxMonitorRow[] = (outboxRes.data ?? []).map((o) => ({
    id: o.id,
    connection: o.connection,
    eventType: o.event_type,
    aggregateId: o.aggregate_id,
    status: o.status,
    attempts: o.attempts,
    lastError: o.last_error,
    nextAttemptAt: o.next_attempt_at,
    createdAt: o.created_at,
    sentAt: o.sent_at,
  }));

  return { holds, outbox };
}
