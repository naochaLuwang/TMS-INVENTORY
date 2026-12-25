import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import { log } from "@/lib/logging/logger";
import { postWebsiteStockCache } from "./website-internal-client";

type OutboxRow = {
  id: number;
  connection: string;
  event_type: string;
  aggregate_id: string;
  payload: Record<string, unknown> | null;
  attempts: number;
};

export type OutboxWorkerResult = {
  expiredHolds: unknown;
  claimed: number;
  sent: number;
  failed: number;
  skippedExternalPush: boolean;
};

async function collectAffectedVariants(events: OutboxRow[]): Promise<string[]> {
  const variantIds = new Set<string>();
  const holdIds = new Set<string>();

  for (const ev of events) {
    const payload = ev.payload ?? {};
    const lines = payload.lines;
    if (Array.isArray(lines)) {
      for (const line of lines) {
        if (
          line &&
          typeof line === "object" &&
          typeof (line as { variant_id?: unknown }).variant_id === "string"
        ) {
          variantIds.add((line as { variant_id: string }).variant_id);
        }
      }
    }
    if (typeof payload.hold_id === "string") {
      holdIds.add(payload.hold_id);
    } else if (ev.aggregate_id) {
      holdIds.add(ev.aggregate_id);
    }
  }

  if (variantIds.size === 0 && holdIds.size > 0) {
    const admin = createAdminClient();
    const { data } = await admin
      .from("stock_reservations")
      .select("variant_id")
      .eq("reference_type", "online_hold")
      .in("reference_id", Array.from(holdIds));
    for (const row of data ?? []) {
      if (row.variant_id) variantIds.add(row.variant_id);
    }
  }

  return Array.from(variantIds);
}

async function computeWebsiteStockItems(variantIds: string[]) {
  if (variantIds.length === 0) return [];
  const admin = createAdminClient();

  const { data: mappings } = await admin
    .from("external_product_mappings")
    .select("variant_id, external_variant_id")
    .in("variant_id", variantIds);

  if (!mappings || mappings.length === 0) return [];

  const { data: locs } = await admin
    .from("locations")
    .select("id")
    .eq("is_active", true)
    .eq("is_system", false)
    .eq("online_fulfillment_enabled", true);

  const onlineLocIds = (locs ?? []).map((l) => l.id);
  const availByVariant = new Map<string, number>();

  if (onlineLocIds.length > 0) {
    const todayIst = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());

    const { data: balances } = await admin
      .from("inventory_balances")
      .select(
        "variant_id, on_hand, reserved, batch:product_batches(expiry_date)",
      )
      .in("variant_id", variantIds)
      .in("location_id", onlineLocIds)
      .eq("classification", "sellable");

    for (const row of balances ?? []) {
      const batch = Array.isArray(row.batch) ? row.batch[0] : row.batch;
      if (batch?.expiry_date && batch.expiry_date < todayIst) continue;
      const avail = Math.max(
        0,
        Number(row.on_hand ?? 0) - Number(row.reserved ?? 0),
      );
      availByVariant.set(
        row.variant_id,
        (availByVariant.get(row.variant_id) ?? 0) + avail,
      );
    }
  }

  return mappings.map((m) => ({
    externalVariantId: m.external_variant_id,
    qty: Math.max(0, Math.floor(availByVariant.get(m.variant_id) ?? 0)),
  }));
}

export async function runOutboxWorker(limit = 50): Promise<OutboxWorkerResult> {
  const admin = createAdminClient();

  const { data: expiredHolds, error: expireErr } = await admin.rpc(
    "expire_online_holds",
    { p_limit: 200 },
  );
  if (expireErr) {
    log("warn", "online_outbox.expire_holds_failed", {
      message: expireErr.message,
    });
  }

  const { data: claimedRows, error: claimErr } = await admin.rpc(
    "integration_claim_outbox",
    { p_limit: limit, p_lease_seconds: 120 },
  );
  if (claimErr) {
    throw claimErr;
  }

  const events = (Array.isArray(claimedRows) ? claimedRows : []) as OutboxRow[];
  if (events.length === 0) {
    return {
      expiredHolds: expiredHolds ?? null,
      claimed: 0,
      sent: 0,
      failed: 0,
      skippedExternalPush: true,
    };
  }

  const { data: setting } = await admin
    .from("integration_settings")
    .select("enabled")
    .eq("key", "online_stock_auto_push")
    .maybeSingle();

  const canPushWebsite =
    Boolean(setting?.enabled) &&
    Boolean(process.env.WEBSITE_BASE_URL) &&
    Boolean(process.env.TMS_INTEGRATION_SECRET);

  let sent = 0;
  let failed = 0;

  if (!canPushWebsite) {
    for (const ev of events) {
      await admin.rpc("integration_complete_outbox", {
        p_id: ev.id,
        p_ok: true,
      });
      sent += 1;
    }
    return {
      expiredHolds: expiredHolds ?? null,
      claimed: events.length,
      sent,
      failed: 0,
      skippedExternalPush: true,
    };
  }

  let pushError: string | null = null;
  try {
    const variantIds = await collectAffectedVariants(events);
    const items = await computeWebsiteStockItems(variantIds);
    if (items.length > 0) {
      await postWebsiteStockCache(items);
    }
  } catch (err) {
    pushError =
      err instanceof Error ? err.message : "Website stock push failed";
    log("warn", "online_outbox.website_push_failed", { message: pushError });
  }

  for (const ev of events) {
    if (pushError) {
      await admin.rpc("integration_complete_outbox", {
        p_id: ev.id,
        p_ok: false,
        p_error: pushError,
      });
      failed += 1;
    } else {
      await admin.rpc("integration_complete_outbox", {
        p_id: ev.id,
        p_ok: true,
      });
      sent += 1;
    }
  }

  return {
    expiredHolds: expiredHolds ?? null,
    claimed: events.length,
    sent,
    failed,
    skippedExternalPush: false,
  };
}
