import "server-only";

import { createClient } from "@/lib/supabase/server";
import { fromDbError } from "@/lib/errors/app-error";
import { runOperation } from "@/lib/errors/run-operation";
import type {
  AdjustmentInput,
  OpeningInput,
  ReceiptInput,
  TransferInput,
} from "./schemas";

type Nested<T> = T | T[] | null;

function one<T>(value: Nested<T>): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

export type BalanceRow = {
  id: string;
  onHand: number;
  reserved: number;
  avgUnitCost: number;
  classification: string;
  locationName: string;
  locationCode: string;
  sku: string;
  variantName: string;
  productName: string;
  batchNo: string | null;
  expiryDate: string | null;
};

export type MovementRow = {
  id: string;
  movementType: string;
  signedQty: number;
  classification: string;
  createdAt: string;
  referenceNo: string | null;
  reason: string | null;
  locationName: string;
  sourceLocationName: string;
  destinationLocationName: string;
  sku: string;
  variantName: string;
  batchNo: string | null;
};

export type MovementFlowRow = {
  createdAt: string;
  movementType: string;
  signedQty: number;
  sku: string;
};

export type TransferRow = {
  movementGroupId: string;
  createdAt: string;
  sourceLocationName: string;
  destinationLocationName: string;
  referenceNo: string | null;
  reason: string | null;
  lineCount: number;
  totalQty: number;
};

const movementSelect =
  "id, movement_type, signed_qty, classification, created_at, reference_no, reason, locations!inventory_movements_location_id_fkey(name), source:locations!inventory_movements_source_location_id_fkey(name), destination:locations!inventory_movements_destination_location_id_fkey(name), product_variants(sku, name), product_batches(batch_no)";

function mapMovement(row: {
  id: string;
  movement_type: string;
  signed_qty: number;
  classification: string;
  created_at: string;
  reference_no: string | null;
  reason: string | null;
  locations: Nested<{ name: string }>;
  source: Nested<{ name: string }>;
  destination: Nested<{ name: string }>;
  product_variants: Nested<{ sku: string; name: string }>;
  product_batches: Nested<{ batch_no: string | null }>;
}): MovementRow {
  const location = one(row.locations);
  const source = one(row.source);
  const destination = one(row.destination);
  const variant = one(row.product_variants);
  const batch = one(row.product_batches);

  return {
    id: row.id,
    movementType: row.movement_type,
    signedQty: row.signed_qty,
    classification: row.classification,
    createdAt: row.created_at,
    referenceNo: row.reference_no,
    reason: row.reason,
    locationName: location?.name ?? "",
    sourceLocationName: source?.name ?? "",
    destinationLocationName: destination?.name ?? "",
    sku: variant?.sku ?? "",
    variantName: variant?.name ?? "",
    batchNo: batch?.batch_no ?? null,
  };
}

export async function listBalances(): Promise<BalanceRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("inventory_balances")
    .select(
      "id, on_hand_qty, reserved_qty, avg_unit_cost, classification, locations(code, name), product_variants(sku, name, products(name)), product_batches(batch_no, expiry_date)",
    )
    .order("updated_at", { ascending: false })
    .limit(200);

  if (error) throw fromDbError(error);

  return (data ?? []).map((row) => {
    const location = one(
      row.locations as Nested<{ code: string; name: string }>,
    );
    const variant = one(
      row.product_variants as Nested<{
        sku: string;
        name: string;
        products: Nested<{ name: string }>;
      }>,
    );
    const product = one(variant?.products ?? null);
    const batch = one(
      row.product_batches as Nested<{
        batch_no: string | null;
        expiry_date: string | null;
      }>,
    );

    return {
      id: row.id as string,
      onHand: row.on_hand_qty as number,
      reserved: row.reserved_qty as number,
      avgUnitCost: Number(row.avg_unit_cost),
      classification: row.classification as string,
      locationName: location?.name ?? "",
      locationCode: location?.code ?? "",
      sku: variant?.sku ?? "",
      variantName: variant?.name ?? "",
      productName: product?.name ?? "",
      batchNo: batch?.batch_no ?? null,
      expiryDate: batch?.expiry_date ?? null,
    };
  });
}

export async function listMovements(): Promise<MovementRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("inventory_movements")
    .select(movementSelect)
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) throw fromDbError(error);

  return (data ?? []).map((row) => mapMovement(row));
}

export async function listMovementsForVariants(
  variantIds: string[],
): Promise<MovementRow[]> {
  if (variantIds.length === 0) return [];

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("inventory_movements")
    .select(movementSelect)
    .in("variant_id", variantIds)
    .order("created_at", { ascending: false })
    .limit(200);

  if (error) throw fromDbError(error);

  return (data ?? []).map((row) => mapMovement(row));
}

/**
 * Ledger rows inside a reporting window for the overview charts and insights.
 * Capped, and the caller is told when the cap was hit so totals are never
 * presented as complete when they are not.
 */
export async function listMovementFlow(
  fromIso: string,
  toIso: string,
  limit = 2000,
): Promise<{ rows: MovementFlowRow[]; truncated: boolean }> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("inventory_movements")
    .select("created_at, movement_type, signed_qty, product_variants(sku)")
    .gte("created_at", fromIso)
    .lt("created_at", toIso)
    .order("created_at", { ascending: false })
    .limit(limit + 1);

  if (error) throw fromDbError(error);

  const rows = (data ?? []).map((row) => {
    const variant = one(row.product_variants as Nested<{ sku: string }>);
    return {
      createdAt: row.created_at as string,
      movementType: row.movement_type as string,
      signedQty: row.signed_qty as number,
      sku: variant?.sku ?? "",
    };
  });

  return { rows: rows.slice(0, limit), truncated: rows.length > limit };
}

export async function listTransfers(): Promise<TransferRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("transfer_log")
    .select(
      "movement_group_id, created_at, source_location_name, destination_location_name, reference_no, reason, line_count, total_qty",
    )
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) throw fromDbError(error);

  return (data ?? []).map((row) => ({
    movementGroupId: row.movement_group_id as string,
    createdAt: row.created_at as string,
    sourceLocationName: row.source_location_name as string,
    destinationLocationName: row.destination_location_name as string,
    referenceNo: row.reference_no as string | null,
    reason: row.reason as string | null,
    lineCount: Number(row.line_count),
    totalQty: Number(row.total_qty),
  }));
}

export async function postOpening(input: OpeningInput, idempotencyKey: string) {
  return runOperation("inventory.opening_balance", async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("post_opening_balance", {
      p_location_id: input.locationId,
      p_variant_id: input.variantId,
      p_batch_id: (input.batchId ?? null) as unknown as string,
      p_bin_id: null as unknown as string,
      p_classification: "sellable",
      p_qty: input.qty,
      p_unit_cost: input.unitCost ?? 0,
      p_reference_no: (input.referenceNo ?? null) as unknown as string,
      p_idempotency_key: idempotencyKey,
    });

    if (error) throw fromDbError(error);
    return data;
  });
}

export async function postReceipt(input: ReceiptInput, idempotencyKey: string) {
  return runOperation("inventory.receipt", async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("post_purchase_receipt", {
      p_location_id: input.locationId,
      p_lines: [
        {
          variant_id: input.variantId,
          batch_id: input.batchId ?? null,
          classification: "sellable",
          qty: input.qty,
          unit_cost: input.unitCost ?? null,
        },
      ],
      p_reference_no: (input.referenceNo ?? null) as unknown as string,
      p_idempotency_key: idempotencyKey,
    });

    if (error) throw fromDbError(error);
    return data;
  });
}

export async function postTransfer(
  input: TransferInput,
  idempotencyKey: string,
) {
  return runOperation("inventory.transfer", async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("post_transfer", {
      p_source_location_id: input.sourceLocationId,
      p_destination_location_id: input.destinationLocationId,
      p_lines: [
        {
          variant_id: input.variantId,
          batch_id: input.batchId ?? null,
          qty: input.qty,
        },
      ],
      p_reference_no: (input.referenceNo ?? null) as unknown as string,
      p_reason: (input.reason ?? null) as unknown as string,
      p_idempotency_key: idempotencyKey,
    });

    if (error) throw fromDbError(error);
    return data;
  });
}

export async function postAdjustment(
  input: AdjustmentInput,
  idempotencyKey: string,
) {
  return runOperation("inventory.adjustment", async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("post_adjustment", {
      p_location_id: input.locationId,
      p_lines: [
        {
          variant_id: input.variantId,
          batch_id: input.batchId ?? null,
          classification: "sellable",
          qty_delta: input.qtyDelta,
        },
      ],
      p_reason: input.reason,
      p_reference_no: (input.referenceNo ?? null) as unknown as string,
      p_idempotency_key: idempotencyKey,
    });

    if (error) throw fromDbError(error);
    return data;
  });
}
