import "server-only";

import { createClient } from "@/lib/supabase/server";
import { fromDbError } from "@/lib/errors/app-error";
import { runOperation } from "@/lib/errors/run-operation";
import { listLocations } from "@/modules/locations/server";
import type {
  CloseTransferInput,
  CreateTransferInput,
  ReceiveTransferInput,
  RequestTransferInput,
  ResolveDiscrepancyInput,
  TransitionTransferInput,
} from "./schemas";

type Nested<T> = T | T[] | null;

function one<T>(value: Nested<T>): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

export type TransferRow = {
  id: string;
  transferNo: string;
  status: string;
  sourceLocationId: string;
  destinationLocationId: string;
  sourceLocationName: string;
  destinationLocationName: string;
  referenceNo: string | null;
  createdAt: string;
  dispatchedAt: string | null;
  lineCount: number;
  totalQty: number;
};

export type TransferLine = {
  id: string;
  sku: string;
  variantName: string;
  productName: string;
  batchNo: string | null;
  expiryDate: string | null;
  requestedQty: number;
  dispatchedQty: number;
  receivedQty: number;
  damagedQty: number;
  returnedQty: number;
  unitCost: number;
};

export type TransferReceipt = {
  id: string;
  receiptNo: string;
  receivedAt: string;
  notes: string | null;
};

export type TransferDiscrepancy = {
  id: string;
  qty: number;
  reason: string;
  status: string;
  createdAt: string;
};

export type TransferDetail = TransferRow & {
  reason: string | null;
  dispatchedAt: string | null;
  receivedAt: string | null;
  lines: TransferLine[];
  receipts: TransferReceipt[];
  discrepancies: TransferDiscrepancy[];
};

export async function listTransfers(): Promise<TransferRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("stock_transfers")
    .select(
      "id, transfer_no, status, reference_no, created_at, dispatched_at, source_location_id, destination_location_id, source:locations!stock_transfers_source_location_id_fkey(name), destination:locations!stock_transfers_destination_location_id_fkey(name), stock_transfer_items(requested_qty)",
    )
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) throw fromDbError(error);

  return (data ?? []).map((row) => {
    const source = one(row.source as Nested<{ name: string }>);
    const destination = one(row.destination as Nested<{ name: string }>);
    const items = (row.stock_transfer_items ?? []) as {
      requested_qty: number;
    }[];

    return {
      id: row.id as string,
      transferNo: row.transfer_no as string,
      status: row.status as string,
      sourceLocationId: row.source_location_id as string,
      destinationLocationId: row.destination_location_id as string,
      sourceLocationName: source?.name ?? "",
      destinationLocationName: destination?.name ?? "",
      referenceNo: row.reference_no as string | null,
      createdAt: row.created_at as string,
      dispatchedAt: row.dispatched_at as string | null,
      lineCount: items.length,
      totalQty: items.reduce((sum, item) => sum + item.requested_qty, 0),
    };
  });
}

export async function getTransfer(id: string): Promise<TransferDetail | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("stock_transfers")
    .select(
      `id, transfer_no, status, reference_no, reason, created_at, dispatched_at, received_at,
       source_location_id, destination_location_id,
       source:locations!stock_transfers_source_location_id_fkey(name),
       destination:locations!stock_transfers_destination_location_id_fkey(name),
       stock_transfer_items(
         id, requested_qty, dispatched_qty, received_qty, damaged_qty, returned_qty, unit_cost,
         product_variants(sku, name, products(name)),
         product_batches(batch_no, expiry_date)
       ),
       transfer_receipts(id, receipt_no, received_at, notes),
       transfer_discrepancies(id, qty, reason, status, created_at)`,
    )
    .eq("id", id)
    .maybeSingle();

  if (error) throw fromDbError(error);
  if (!data) return null;

  const source = one(data.source as Nested<{ name: string }>);
  const destination = one(data.destination as Nested<{ name: string }>);

  const items = (data.stock_transfer_items ?? []) as {
    id: string;
    requested_qty: number;
    dispatched_qty: number;
    received_qty: number;
    damaged_qty: number;
    returned_qty: number;
    unit_cost: string | number;
    product_variants: Nested<{
      sku: string;
      name: string;
      products: Nested<{ name: string }>;
    }>;
    product_batches: Nested<{
      batch_no: string | null;
      expiry_date: string | null;
    }>;
  }[];

  const lines: TransferLine[] = items
    .map((item) => {
      const variant = one(item.product_variants);
      const product = one(variant?.products ?? null);
      const batch = one(item.product_batches);
      return {
        id: item.id,
        sku: variant?.sku ?? "",
        variantName: variant?.name ?? "",
        productName: product?.name ?? "",
        batchNo: batch?.batch_no ?? null,
        expiryDate: batch?.expiry_date ?? null,
        requestedQty: item.requested_qty,
        dispatchedQty: item.dispatched_qty,
        receivedQty: item.received_qty,
        damagedQty: item.damaged_qty,
        returnedQty: item.returned_qty,
        unitCost: Number(item.unit_cost),
      };
    })
    .sort((a, b) => a.sku.localeCompare(b.sku));

  const receipts = (
    (data.transfer_receipts ?? []) as {
      id: string;
      receipt_no: string;
      received_at: string;
      notes: string | null;
    }[]
  )
    .map((receipt) => ({
      id: receipt.id,
      receiptNo: receipt.receipt_no,
      receivedAt: receipt.received_at,
      notes: receipt.notes,
    }))
    .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));

  const discrepancies = (
    (data.transfer_discrepancies ?? []) as {
      id: string;
      qty: number;
      reason: string;
      status: string;
      created_at: string;
    }[]
  ).map((row) => ({
    id: row.id,
    qty: row.qty,
    reason: row.reason,
    status: row.status,
    createdAt: row.created_at,
  }));

  return {
    id: data.id as string,
    transferNo: data.transfer_no as string,
    status: data.status as string,
    sourceLocationId: data.source_location_id as string,
    destinationLocationId: data.destination_location_id as string,
    sourceLocationName: source?.name ?? "",
    destinationLocationName: destination?.name ?? "",
    referenceNo: data.reference_no as string | null,
    reason: data.reason as string | null,
    createdAt: data.created_at as string,
    dispatchedAt: data.dispatched_at as string | null,
    receivedAt: data.received_at as string | null,
    lineCount: lines.length,
    totalQty: lines.reduce((sum, line) => sum + line.requestedQty, 0),
    lines,
    receipts,
    discrepancies,
  };
}

export type NetworkLocation = {
  id: string;
  code: string;
  name: string;
  type: string;
};

export type NetworkAvailabilityRow = {
  locationId: string;
  locationCode: string;
  locationName: string;
  locationType: string;
  variantId: string;
  sku: string;
  productName: string;
  variantName: string;
  available: number;
};

export type TransferCapabilities = {
  canApprove: boolean;
  canExecute: boolean;
  canReceive: boolean;
  canClose: boolean;
};

/** Active branch/warehouse locations a requester may name as a source. */
export async function listNetworkLocations(): Promise<NetworkLocation[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("list_network_locations");
  if (error) throw fromDbError(error);

  return (data ?? []).map(
    (row: {
      location_id: string;
      code: string;
      name: string;
      type: string;
    }) => ({
      id: row.location_id,
      code: row.code,
      name: row.name,
      type: row.type,
    }),
  );
}

/** Aggregate sellable availability across the network for a search term. */
export async function listNetworkAvailability(input: {
  sourceLocationId: string | null;
  query?: string | null;
}): Promise<NetworkAvailabilityRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("list_network_availability", {
    p_query: input.query ?? "",
    p_location_id: (input.sourceLocationId ?? null) as unknown as string,
  });
  if (error) throw fromDbError(error);

  return (data ?? []).map(
    (row: {
      location_id: string;
      location_code: string;
      location_name: string;
      location_type: string;
      variant_id: string;
      sku: string;
      product_name: string;
      variant_name: string;
      available: number;
    }) => ({
      locationId: row.location_id,
      locationCode: row.location_code,
      locationName: row.location_name,
      locationType: row.location_type,
      variantId: row.variant_id,
      sku: row.sku,
      productName: row.product_name,
      variantName: row.variant_name,
      available: row.available,
    }),
  );
}

/** Source locations the signed-in user can approve requests for. */
async function approvableLocationIds(): Promise<string[] | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("has_permission", {
    p_permission: "transfer.approve",
  });
  if (error || !data) return null;

  const locations = await listLocations();
  return locations
    .filter(
      (location) =>
        (location.type === "branch" || location.type === "warehouse") &&
        !location.is_system,
    )
    .map((location) => location.id);
}

/** Requests waiting for a decision by the signed-in user. */
export async function listAwaitingApproval(): Promise<TransferRow[]> {
  const ids = await approvableLocationIds();
  if (!ids || ids.length === 0) return [];

  const approvable = new Set(ids);
  const transfers = await listTransfers();
  return transfers.filter(
    (transfer) =>
      transfer.status === "requested" &&
      approvable.has(transfer.sourceLocationId),
  );
}

export async function getTransferCapabilities(
  sourceLocationId: string,
  destinationLocationId: string,
): Promise<TransferCapabilities> {
  const supabase = await createClient();
  const [approve, execute, receive, sourceAccess, destinationAccess] =
    await Promise.all([
      supabase.rpc("has_permission", { p_permission: "transfer.approve" }),
      supabase.rpc("has_permission", { p_permission: "inventory.transfer" }),
      supabase.rpc("has_permission", { p_permission: "inventory.receive" }),
      supabase.rpc("has_location_access", {
        p_location_id: sourceLocationId,
      }),
      supabase.rpc("has_location_access", {
        p_location_id: destinationLocationId,
      }),
    ]);

  const canApprove = !!approve.data && !!sourceAccess.data;
  const canExecute = !!execute.data && !!sourceAccess.data;
  const canReceive = !!receive.data && !!destinationAccess.data;

  return {
    canApprove,
    canExecute,
    canReceive,
    canClose: canReceive || (!!execute.data && !!sourceAccess.data),
  };
}

export async function requestTransfer(
  input: RequestTransferInput,
  idempotencyKey: string,
) {
  return runOperation("transfers.request", async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("request_transfer", {
      p_payload: {
        source_location_id: input.sourceLocationId,
        destination_location_id: input.destinationLocationId,
        reason: input.reason,
        lines: input.lines.map((line) => ({
          variant_id: line.variantId,
          qty: line.qty,
        })),
      },
      p_idempotency_key: idempotencyKey,
    });

    if (error) throw fromDbError(error);
    return data as unknown as {
      transfer_id: string;
      transfer_no: string;
      status: string;
    };
  });
}

export async function createTransfer(
  input: CreateTransferInput,
  idempotencyKey: string,
) {
  return runOperation("transfers.create", async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("create_transfer", {
      p_payload: {
        source_location_id: input.sourceLocationId,
        destination_location_id: input.destinationLocationId,
        reference_no: input.referenceNo ?? null,
        reason: input.reason ?? null,
        lines: input.lines.map((line) => ({
          variant_id: line.variantId,
          batch_id: line.batchId ?? null,
          qty: line.qty,
        })),
      },
      p_idempotency_key: idempotencyKey,
    });

    if (error) throw fromDbError(error);
    return data as unknown as { transfer_id: string; transfer_no: string };
  });
}

export async function transitionTransfer(
  input: TransitionTransferInput,
  idempotencyKey: string,
) {
  return runOperation("transfers.transition", async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("transition_transfer", {
      p_transfer_id: input.id,
      p_action: input.action,
      p_reason: input.reason ?? null,
      p_idempotency_key: idempotencyKey,
    });
    if (error) throw fromDbError(error);
    return data as unknown as { transfer_id: string; status: string };
  });
}

export async function resolveDiscrepancy(
  input: ResolveDiscrepancyInput,
  idempotencyKey: string,
) {
  return runOperation("transfers.resolve_discrepancy", async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("resolve_transfer_discrepancy", {
      p_discrepancy_id: input.discrepancyId,
      p_reason: input.reason,
      p_idempotency_key: idempotencyKey,
    });
    if (error) throw fromDbError(error);
    return data;
  });
}

export async function reserveTransfer(id: string, idempotencyKey: string) {
  return runOperation("transfers.reserve", async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("reserve_transfer", {
      p_transfer_id: id,
      p_idempotency_key: idempotencyKey,
    });
    if (error) throw fromDbError(error);
    return data;
  });
}

export async function dispatchTransfer(id: string, idempotencyKey: string) {
  return runOperation("transfers.dispatch", async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("dispatch_transfer", {
      p_transfer_id: id,
      p_idempotency_key: idempotencyKey,
    });
    if (error) throw fromDbError(error);
    return data;
  });
}

export async function receiveTransfer(
  input: ReceiveTransferInput,
  idempotencyKey: string,
) {
  return runOperation("transfers.receive", async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("receive_transfer", {
      p_payload: {
        transfer_id: input.transferId,
        notes: input.notes ?? null,
        lines: input.lines.map((line) => ({
          item_id: line.itemId,
          received_qty: line.receivedQty,
          damaged_qty: line.damagedQty,
        })),
      },
      p_idempotency_key: idempotencyKey,
    });
    if (error) throw fromDbError(error);
    return data as unknown as { status: string; receipt_no: string };
  });
}

export async function closeTransfer(
  input: CloseTransferInput,
  idempotencyKey: string,
) {
  return runOperation("transfers.close", async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("close_transfer", {
      p_payload: { transfer_id: input.transferId, reason: input.reason },
      p_idempotency_key: idempotencyKey,
    });
    if (error) throw fromDbError(error);
    return data;
  });
}

export async function cancelTransfer(id: string, idempotencyKey: string) {
  return runOperation("transfers.cancel", async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("cancel_transfer", {
      p_transfer_id: id,
      p_idempotency_key: idempotencyKey,
    });
    if (error) throw fromDbError(error);
    return data;
  });
}
