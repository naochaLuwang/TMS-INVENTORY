import "server-only";

import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { AppError, fromDbError } from "@/lib/errors/app-error";
import { runOperation } from "@/lib/errors/run-operation";
import { requireCapability } from "@/lib/auth/viewer";

function websiteAdminClient() {
  const url = process.env.WEBSITE_SUPABASE_URL;
  const key = process.env.WEBSITE_SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new AppError(
      "INTERNAL",
      "Online store credentials are not configured.",
      503,
    );
  }
  return createSupabaseClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export type PickupFulfillment = {
  id: string;
  externalOrderId: string;
  locationId: string;
  status: string;
  paymentStatus: string;
  collectedAmount: number;
  collectedMethod: string | null;
  createdAt: string;
};

export async function getPickupFulfillment(
  externalOrderId: string,
): Promise<PickupFulfillment | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("online_pickup_fulfillments")
    .select(
      "id, external_order_id, location_id, status, payment_status, collected_amount, collected_method, created_at",
    )
    .eq("external_order_id", externalOrderId)
    .maybeSingle();

  if (error) {
    // Graceful fallback before 20261221001700_bopis_pickup.sql is applied.
    return null;
  }
  if (!data) return null;
  return {
    id: data.id,
    externalOrderId: data.external_order_id,
    locationId: data.location_id,
    status: data.status,
    paymentStatus: data.payment_status,
    collectedAmount: Number(data.collected_amount ?? 0),
    collectedMethod: data.collected_method ?? null,
    createdAt: data.created_at,
  };
}

export type BranchPickupOrder = {
  id: string;
  status: string;
  paymentStatus: string;
  paymentMethod: string;
  total: number;
  customerName: string | null;
  customerPhone: string | null;
  shippingLabel: string | null;
  createdAt: string;
  items: {
    barcode: string | null;
    sku: string | null;
    name: string;
    qty: number;
  }[];
  fulfillmentStatus: string | null;
  reservedLocationId: string | null;
};

export function branchMatchesLabel(
  branch: { code: string; name: string },
  shippingLabel: string | null | undefined,
): boolean {
  const label = (shippingLabel ?? "").toLowerCase().trim();
  if (!label) return false;
  const code = branch.code.toLowerCase();
  const name = branch.name.toLowerCase();

  // 1. Check code match (exact or substring)
  if (label.includes(code) || code.includes(label)) return true;

  // 2. Check if label contains any word from the branch name
  //    e.g. label "wangkhei store pickup" matches name word "wangkhei"
  const nameWords = name.split(" ");
  if (nameWords.some((word) => label.includes(word))) return true;

  // 3. Check full name/label inclusion (original fallback)
  if (label.includes(name) || name.includes(label)) return true;

  return false;
}

export async function listActivePickupOrders(
  locationId: string,
  locationName: string,
  locationCode: string,
): Promise<BranchPickupOrder[]> {
  if (
    !process.env.WEBSITE_SUPABASE_URL ||
    !process.env.WEBSITE_SUPABASE_SERVICE_ROLE_KEY
  ) {
    return [];
  }

  const web = websiteAdminClient();
  const { data, error } = await web
    .from("orders")
    .select(
      "id, status, payment_status, payment_method, total, shipping_address, shipping_label, created_at, order_items(product_name, sku, quantity, product_variants(barcode))",
    )
    .eq("order_type", "pickup")
    .in("status", ["pending", "confirmed", "ready_for_pickup"])
    .order("created_at", { ascending: false })
    .limit(50);

  if (error || !data) return [];

  console.error("[pickup] website orders", data);
  console.error("[pickup] location", {
    locationId,
    locationName,
    locationCode,
  });

  const supabase = await createClient();
  const orderIds = data.map((o) => String(o.id));
  const { data: fulfillments } =
    orderIds.length > 0
      ? await supabase
          .from("online_pickup_fulfillments")
          .select("external_order_id, location_id, status")
          .in("external_order_id", orderIds)
      : { data: [] };

  console.error("[pickup] fulfillments", fulfillments);

  const fulfillmentByOrder = new Map<
    string,
    { locationId: string; status: string }
  >();
  for (const f of fulfillments ?? []) {
    fulfillmentByOrder.set(f.external_order_id, {
      locationId: f.location_id,
      status: f.status,
    });
  }

  const location = { code: locationCode, name: locationName };

  return data
    .filter((row) => {
      const f = fulfillmentByOrder.get(row.id);
      if (f && f.locationId !== locationId && f.status !== "cancelled") {
        return false;
      }
      const label = String(row.shipping_label ?? "").toLowerCase();
      if (!f && label && !branchMatchesLabel(location, row.shipping_label)) {
        return false;
      }
      return true;
    })
    .map((row) => {
      const addr = (row.shipping_address ?? {}) as Record<string, unknown>;
      const f = fulfillmentByOrder.get(row.id);
      const items = (
        (row.order_items ?? []) as Array<{
          product_name: string;
          sku: string | null;
          quantity: number;
          product_variants?:
            { barcode?: string | null } | { barcode?: string | null }[] | null;
        }>
      ).map((item) => {
        const pv = Array.isArray(item.product_variants)
          ? item.product_variants[0]
          : item.product_variants;
        return {
          barcode: pv?.barcode?.trim() || null,
          sku: item.sku,
          name: item.product_name,
          qty: item.quantity,
        };
      });
      return {
        id: row.id,
        status: row.status,
        paymentStatus: row.payment_status,
        paymentMethod: row.payment_method,
        total: Number(row.total ?? 0),
        customerName:
          typeof addr.full_name === "string"
            ? addr.full_name
            : typeof addr.name === "string"
              ? addr.name
              : null,
        customerPhone: typeof addr.phone === "string" ? addr.phone : null,
        shippingLabel: row.shipping_label ?? null,
        createdAt: row.created_at,
        items,
        fulfillmentStatus: f?.status ?? null,
        reservedLocationId: f?.locationId ?? null,
      };
    });
}

export async function reserveAndMarkReadyPickup(input: {
  externalOrderId: string;
  locationId: string;
  lines: { barcode: string; qty: number }[];
  paymentStatus: string;
}) {
  return runOperation("online_pickup.reserve", async () => {
    await requireCapability("pos.sell");
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("reserve_online_pickup", {
      p_external_order_id: input.externalOrderId,
      p_location_id: input.locationId,
      p_lines: input.lines,
      p_payment_status: input.paymentStatus,
      p_idempotency_key: `reserve:${input.externalOrderId}`,
    });
    if (error) throw fromDbError(error);

    if (
      process.env.WEBSITE_SUPABASE_URL &&
      process.env.WEBSITE_SUPABASE_SERVICE_ROLE_KEY
    ) {
      const web = websiteAdminClient();
      await web
        .from("orders")
        .update({ status: "ready_for_pickup" })
        .eq("id", input.externalOrderId);
    }

    return data;
  });
}

export async function handoverPickupOrder(input: {
  externalOrderId: string;
  locationId: string;
  shiftId?: string | null;
  collectedAmount?: number;
  collectedMethod?: string | null;
}) {
  return runOperation("online_pickup.handover", async () => {
    await requireCapability("pos.sell");
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("handover_online_pickup", {
      p_external_order_id: input.externalOrderId,
      p_location_id: input.locationId,
      p_idempotency_key: `handover:${input.externalOrderId}`,
      p_shift_id: input.shiftId ?? null,
      p_collected_amount: input.collectedAmount ?? 0,
      p_collected_method: input.collectedMethod ?? null,
    });
    if (error) throw fromDbError(error);

    if (
      process.env.WEBSITE_SUPABASE_URL &&
      process.env.WEBSITE_SUPABASE_SERVICE_ROLE_KEY
    ) {
      const web = websiteAdminClient();
      await web
        .from("orders")
        .update({ status: "picked_up", payment_status: "paid" })
        .eq("id", input.externalOrderId);
    }

    return data;
  });
}

export async function releasePickupOrder(input: {
  externalOrderId: string;
  nextWebsiteStatus: "no_show" | "cancelled";
}) {
  return runOperation("online_pickup.release", async () => {
    await requireCapability("pos.sell");
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("release_online_pickup", {
      p_external_order_id: input.externalOrderId,
      p_idempotency_key: `release:${input.externalOrderId}:${Date.now()}`,
    });
    if (error) throw fromDbError(error);

    if (
      process.env.WEBSITE_SUPABASE_URL &&
      process.env.WEBSITE_SUPABASE_SERVICE_ROLE_KEY
    ) {
      const web = websiteAdminClient();
      await web
        .from("orders")
        .update({ status: input.nextWebsiteStatus })
        .eq("id", input.externalOrderId);
    }

    return data;
  });
}

export type DeliveryFulfillment = {
  id: string;
  externalOrderId: string;
  locationId: string;
  status: string;
  createdAt: string;
};

export async function getDeliveryFulfillment(
  externalOrderId: string,
): Promise<DeliveryFulfillment | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("online_delivery_fulfillments")
    .select("id, external_order_id, location_id, status, created_at")
    .eq("external_order_id", externalOrderId)
    .maybeSingle();

  if (error || !data) return null;
  return {
    id: data.id,
    externalOrderId: data.external_order_id,
    locationId: data.location_id,
    status: data.status,
    createdAt: data.created_at,
  };
}

export async function dispatchDeliveryOrder(externalOrderId: string) {
  return runOperation("online_delivery.dispatch", async () => {
    await requireCapability("pos.sell");
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("dispatch_online_delivery", {
      p_external_order_id: externalOrderId,
    });
    if (error) throw fromDbError(error);
    return data;
  });
}
