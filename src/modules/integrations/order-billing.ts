"use server";

import "server-only";

import { revalidatePath } from "next/cache";
import { requireCapability } from "@/lib/auth/viewer";
import { createClient } from "@/lib/supabase/server";
import { toActionError } from "@/lib/errors/app-error";
import { getOnlineOrder } from "@/modules/integrations/online-orders";

export type ConvertOnlineOrderResult =
  { ok: true; saleId: string; saleNo: string } | { ok: false; error: string };

function tenderMethod(paymentMethod: string) {
  const method = paymentMethod.toLowerCase();
  if (method.includes("upi") || method.includes("razorpay")) return "upi";
  if (method.includes("card")) return "card";
  return "cash";
}

export async function convertOnlineOrderToPosAction(
  orderId: string,
  locationId: string,
): Promise<ConvertOnlineOrderResult> {
  try {
    await requireCapability("pos.sell");
    const order = await getOnlineOrder(orderId);
    if (!order) return { ok: false, error: "Order not found." };
    if (order.status === "cancelled") {
      return { ok: false, error: "Cancelled orders cannot be converted." };
    }

    const supabase = await createClient();

    const skus = [
      ...new Set(
        order.items
          .map((item) => item.sku)
          .filter((sku): sku is string => Boolean(sku)),
      ),
    ];
    const barcodes = [
      ...new Set(
        order.items
          .map((item) => item.barcode)
          .filter((barcode): barcode is string => Boolean(barcode)),
      ),
    ];

    const variantBySku = new Map<string, string>();
    const variantByBarcode = new Map<string, string>();

    if (skus.length > 0) {
      const { data, error } = await supabase
        .from("product_variants")
        .select("id, sku")
        .in("sku", skus);
      if (error) throw error;
      for (const row of data ?? []) variantBySku.set(row.sku, row.id);
    }
    if (barcodes.length > 0) {
      const { data, error } = await supabase
        .from("product_barcodes")
        .select("barcode, variant_id")
        .in("barcode", barcodes);
      if (error) throw error;
      for (const row of data ?? []) {
        variantByBarcode.set(row.barcode, row.variant_id);
      }
    }

    const lines = order.items.map((item) => {
      const variantId =
        (item.sku ? variantBySku.get(item.sku) : undefined) ??
        (item.barcode ? variantByBarcode.get(item.barcode) : undefined);
      if (!variantId) {
        throw new Error(
          `No catalogue match for ${item.sku ?? item.name}. Add the product or scan its SKU first.`,
        );
      }
      return {
        variant_id: variantId,
        qty: item.qty,
        unit_price: Number(item.unitPrice.toFixed(2)),
      };
    });

    const itemsSubtotal = order.items.reduce(
      (sum, item) => sum + item.unitPrice * item.qty,
      0,
    );
    const diff = Number((itemsSubtotal - order.total).toFixed(2));

    const tenders =
      order.paymentStatus === "paid" && order.total > 0
        ? [
            {
              method: tenderMethod(order.paymentMethod),
              amount: Number(order.total.toFixed(2)),
            },
          ]
        : [];

    const { data, error } = await supabase.rpc("complete_sale", {
      p_location_id: locationId,
      p_lines: JSON.stringify(lines),
      p_tenders: JSON.stringify(tenders),
      p_customer_name: order.customerName ?? order.address.name ?? "Guest",
      p_customer_phone: order.customerPhone ?? order.address.phone ?? null,
      p_customer_gstin: null,
      p_notes: `Online order #${order.id.slice(0, 8).toUpperCase()}`,
      p_idempotency_key: `online-order:${order.id}`,
      p_bill_discount_type: diff > 0 ? "amount" : "none",
      p_bill_discount_value: diff > 0 ? diff : 0,
      p_extra_charge_amount: diff < 0 ? Math.abs(diff) : 0,
      p_extra_charge_label: diff < 0 ? "Shipping / charges" : null,
      p_coupon_code: null,
    });

    if (error) throw error;

    const result = (data ?? {}) as { sale_id?: string; sale_no?: string };
    if (!result.sale_id) {
      return { ok: false, error: "Could not create the POS bill." };
    }

    revalidatePath("/online-orders");
    revalidatePath(`/online-orders/${orderId}`);
    revalidatePath("/pos");
    revalidatePath("/pos/sales");
    revalidatePath("/pos/shift");

    return {
      ok: true,
      saleId: result.sale_id,
      saleNo: result.sale_no ?? "",
    };
  } catch (error) {
    const mapped = toActionError(error);
    return { ok: false, error: mapped.error };
  }
}
