import "server-only";

import { createClient } from "@/lib/supabase/server";
import { fromDbError } from "@/lib/errors/app-error";
import { runOperation } from "@/lib/errors/run-operation";
import type { ReorderRuleInput } from "./schemas";

type Nested<T> = T | T[] | null;

function one<T>(value: Nested<T>): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

export type ReorderRuleRow = {
  id: string;
  variantId: string;
  sku: string;
  productName: string;
  variantName: string;
  reorderPoint: number;
  targetQty: number;
  isActive: boolean;
};

export type ReplenishmentSuggestion = {
  ruleId: string;
  variantId: string;
  sku: string;
  productName: string;
  variantName: string;
  available: number;
  reorderPoint: number;
  targetQty: number;
  suggestedQty: number;
};

export async function listReorderRules(
  locationId: string,
): Promise<ReorderRuleRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("reorder_rules")
    .select(
      "id, variant_id, reorder_point, target_qty, is_active, product_variants(sku, name, products(name))",
    )
    .eq("location_id", locationId);

  if (error) throw fromDbError(error);

  return (data ?? [])
    .map((row) => {
      const variant = one(row.product_variants);
      const product = variant ? one(variant.products) : null;
      return {
        id: row.id,
        variantId: row.variant_id,
        sku: variant?.sku ?? "",
        productName: product?.name ?? "",
        variantName: variant?.name ?? "",
        reorderPoint: row.reorder_point,
        targetQty: row.target_qty,
        isActive: row.is_active,
      };
    })
    .sort((a, b) => a.sku.localeCompare(b.sku));
}

export async function listReplenishmentSuggestions(
  locationId: string,
): Promise<ReplenishmentSuggestion[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("list_replenishment_suggestions", {
    p_location_id: locationId,
  });

  if (error) throw fromDbError(error);

  return (data ?? []).map(
    (row: {
      rule_id: string;
      variant_id: string;
      sku: string;
      product_name: string;
      variant_name: string;
      available: number;
      reorder_point: number;
      target_qty: number;
      suggested_qty: number;
    }) => ({
      ruleId: row.rule_id,
      variantId: row.variant_id,
      sku: row.sku,
      productName: row.product_name,
      variantName: row.variant_name,
      available: row.available,
      reorderPoint: row.reorder_point,
      targetQty: row.target_qty,
      suggestedQty: row.suggested_qty,
    }),
  );
}

export async function setReorderRule(
  input: ReorderRuleInput,
  idempotencyKey: string,
) {
  return runOperation("replenishment.rule.set", async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("set_reorder_rule", {
      p_location_id: input.locationId,
      p_variant_id: input.variantId,
      p_reorder_point: input.reorderPoint,
      p_target_qty: input.targetQty,
      p_is_active: input.isActive,
      p_idempotency_key: idempotencyKey,
    });

    if (error) throw fromDbError(error);
    return data as unknown as { rule_id: string; is_active: boolean };
  });
}
