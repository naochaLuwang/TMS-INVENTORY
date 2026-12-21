import "server-only";

import { createClient } from "@/lib/supabase/server";
import { fromDbError } from "@/lib/errors/app-error";
import { listBalances, listMovementsPage } from "@/modules/inventory/server";
import type { MovementRow } from "@/modules/inventory/server";
import {
  aggregateGstSummary,
  aggregateItemSales,
  aggregateSalesByDay,
  aggregateStockValuation,
  aggregateTenderMix,
  summariseStockValuation,
  type DailySalesRow,
  type GstSlabRow,
  type GstSummaryTotals,
  type ItemSalesRow,
  type ItemSalesTotals,
  type PurchaseRegisterRow,
  type PurchaseRegisterTotals,
  type ReturnVoidRow,
  type SalesReportTotals,
  type ShiftReconciliationRow,
  type StockValuationReport,
  type TenderMixRow,
  type TenderMixTotals,
} from "./report-rows";

/** Rows a single export may carry; beyond this the report must be narrowed. */
export const MOVEMENT_REPORT_LIMIT = 5000;
export const SALES_REPORT_LIMIT = 5000;

export async function getStockValuationReport(opts: {
  locationId?: string;
}): Promise<StockValuationReport> {
  const snapshot = await listBalances();
  const scoped = opts.locationId
    ? snapshot.rows.filter((row) => row.locationId === opts.locationId)
    : snapshot.rows;
  const rows = aggregateStockValuation(scoped);

  return {
    rows,
    totals: summariseStockValuation(rows),
    truncated: snapshot.truncated,
  };
}

export async function getMovementReport(opts: {
  fromIso: string;
  toIso: string;
  locationId?: string;
  movementType?: string;
  page?: number;
  pageSize?: number;
}): Promise<{ rows: MovementRow[]; total: number; truncated: boolean }> {
  const result = await listMovementsPage({
    locationId: opts.locationId ?? null,
    movementType: opts.movementType ?? null,
    fromIso: opts.fromIso,
    toIso: opts.toIso,
    page: opts.page ?? 1,
    pageSize: opts.pageSize ?? MOVEMENT_REPORT_LIMIT,
  });

  return {
    rows: result.rows,
    total: result.total,
    truncated: result.total > MOVEMENT_REPORT_LIMIT,
  };
}

/** Daily POS sales summary with void counts and returns. */
export async function getSalesReport(opts: {
  fromIso: string;
  toIso: string;
  locationId?: string;
}): Promise<{
  rows: DailySalesRow[];
  totals: SalesReportTotals;
  truncated: boolean;
}> {
  const supabase = await createClient();

  let salesQuery = supabase
    .from("sales")
    .select(
      "created_at, status, discount_total, taxable_total, gst_total, grand_total, due_total",
      { count: "exact" },
    )
    .gte("created_at", opts.fromIso)
    .lt("created_at", opts.toIso);
  let returnsQuery = supabase
    .from("sales_returns")
    .select("created_at, refund_total", { count: "exact" })
    .gte("created_at", opts.fromIso)
    .lt("created_at", opts.toIso);

  if (opts.locationId) {
    salesQuery = salesQuery.eq("location_id", opts.locationId);
    returnsQuery = returnsQuery.eq("location_id", opts.locationId);
  }

  const [salesRes, returnsRes] = await Promise.all([
    salesQuery
      .order("created_at", { ascending: false })
      .limit(SALES_REPORT_LIMIT),
    returnsQuery
      .order("created_at", { ascending: false })
      .limit(SALES_REPORT_LIMIT),
  ]);

  if (salesRes.error) throw fromDbError(salesRes.error);
  if (returnsRes.error) throw fromDbError(returnsRes.error);

  const salesRows = (salesRes.data ?? []).map((row) => ({
    createdAt: row.created_at,
    status: row.status,
    discountTotal: Number(row.discount_total),
    taxableTotal: Number(row.taxable_total),
    gstTotal: Number(row.gst_total),
    grandTotal: Number(row.grand_total),
    dueTotal: Number(row.due_total),
  }));
  const returnRows = (returnsRes.data ?? []).map((row) => ({
    createdAt: row.created_at,
    refundTotal: Number(row.refund_total),
  }));

  const summary = aggregateSalesByDay(salesRows, returnRows);
  const truncated =
    (salesRes.count ?? salesRows.length) > salesRows.length ||
    (returnsRes.count ?? returnRows.length) > returnRows.length;

  return { ...summary, truncated };
}

/** Item-wise POS sales summary (completed bills only, ex-GST margin). */
export async function getItemSaleReport(opts: {
  fromIso: string;
  toIso: string;
  locationId?: string;
}): Promise<{
  rows: ItemSalesRow[];
  totals: ItemSalesTotals;
  truncated: boolean;
}> {
  const supabase = await createClient();

  let query = supabase
    .from("sale_lines")
    .select(
      "variant_id, sku, product_name, variant_name, qty, discount_amount, taxable_value, gst_amount, line_total, cost_amount, sales!inner(created_at, location_id, status)",
      { count: "exact" },
    )
    .eq("sales.status", "completed")
    .gte("sales.created_at", opts.fromIso)
    .lt("sales.created_at", opts.toIso);

  if (opts.locationId) {
    query = query.eq("sales.location_id", opts.locationId);
  }

  const { data, error, count } = await query
    .order("created_at", { ascending: false })
    .limit(SALES_REPORT_LIMIT);

  if (error) throw fromDbError(error);

  const lines = (data ?? []).map((row) => ({
    variantId: row.variant_id,
    sku: row.sku,
    productName: row.product_name,
    variantName: row.variant_name,
    qty: row.qty,
    discountAmount: Number(row.discount_amount),
    taxableValue: Number(row.taxable_value),
    gstAmount: Number(row.gst_amount),
    lineTotal: Number(row.line_total),
    costAmount: Number(row.cost_amount),
  }));

  const summary = aggregateItemSales(lines);
  return {
    ...summary,
    truncated: (count ?? lines.length) > lines.length,
  };
}

type Nested<T> = T | T[] | null;
function one<T>(value: Nested<T>): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

function round2(value: number) {
  return Math.round(value * 100) / 100;
}

function profileLabel(
  profile: { full_name: string | null; username: string } | null | undefined,
) {
  if (!profile) return "—";
  return profile.full_name?.trim() || profile.username || "—";
}

/** GST slab + HSN breakdown over completed POS bills. */
export async function getGstReport(opts: {
  fromIso: string;
  toIso: string;
  locationId?: string;
}): Promise<{
  rows: GstSlabRow[];
  totals: GstSummaryTotals;
  truncated: boolean;
}> {
  const supabase = await createClient();
  let query = supabase
    .from("sale_lines")
    .select(
      "gst_rate, hsn_code, qty, taxable_value, gst_amount, line_total, sales!inner(created_at, location_id, status)",
      { count: "exact" },
    )
    .eq("sales.status", "completed")
    .gte("sales.created_at", opts.fromIso)
    .lt("sales.created_at", opts.toIso);

  if (opts.locationId) {
    query = query.eq("sales.location_id", opts.locationId);
  }

  const { data, error, count } = await query
    .order("created_at", { ascending: false })
    .limit(SALES_REPORT_LIMIT);

  if (error) throw fromDbError(error);

  const lines = (data ?? []).map((row) => ({
    gstRate: Number(row.gst_rate),
    hsnCode: row.hsn_code,
    qty: row.qty,
    taxableValue: Number(row.taxable_value),
    gstAmount: Number(row.gst_amount),
    lineTotal: Number(row.line_total),
  }));

  return {
    ...aggregateGstSummary(lines),
    truncated: (count ?? lines.length) > lines.length,
  };
}

/** POS tender mix (completed sales collected minus return refunds + due balance). */
export async function getTenderMixReport(opts: {
  fromIso: string;
  toIso: string;
  locationId?: string;
}): Promise<{
  rows: TenderMixRow[];
  totals: TenderMixTotals;
  truncated: boolean;
}> {
  const supabase = await createClient();

  let tendersQuery = supabase
    .from("sale_tenders")
    .select("method, amount, sales!inner(created_at, location_id, status)", {
      count: "exact",
    })
    .eq("sales.status", "completed")
    .gte("sales.created_at", opts.fromIso)
    .lt("sales.created_at", opts.toIso);

  let refundsQuery = supabase
    .from("sale_return_tenders")
    .select("method, amount, sales_returns!inner(created_at, location_id)", {
      count: "exact",
    })
    .gte("sales_returns.created_at", opts.fromIso)
    .lt("sales_returns.created_at", opts.toIso);

  let duesQuery = supabase
    .from("sales")
    .select("due_total")
    .eq("status", "completed")
    .gt("due_total", 0)
    .gte("created_at", opts.fromIso)
    .lt("created_at", opts.toIso);

  if (opts.locationId) {
    tendersQuery = tendersQuery.eq("sales.location_id", opts.locationId);
    refundsQuery = refundsQuery.eq(
      "sales_returns.location_id",
      opts.locationId,
    );
    duesQuery = duesQuery.eq("location_id", opts.locationId);
  }

  const [tendersRes, refundsRes, duesRes] = await Promise.all([
    tendersQuery
      .order("created_at", { ascending: false })
      .limit(SALES_REPORT_LIMIT),
    refundsQuery
      .order("created_at", { ascending: false })
      .limit(SALES_REPORT_LIMIT),
    duesQuery.limit(SALES_REPORT_LIMIT),
  ]);

  if (tendersRes.error) throw fromDbError(tendersRes.error);
  if (refundsRes.error) throw fromDbError(refundsRes.error);
  if (duesRes.error) throw fromDbError(duesRes.error);

  const tenders = (tendersRes.data ?? []).map((row) => ({
    method: row.method,
    amount: Number(row.amount),
  }));
  const refunds = (refundsRes.data ?? []).map((row) => ({
    method: row.method,
    amount: Number(row.amount),
  }));
  const dueTotal = (duesRes.data ?? []).reduce(
    (sum, row) => sum + Number(row.due_total),
    0,
  );

  const truncated =
    (tendersRes.count ?? tenders.length) > tenders.length ||
    (refundsRes.count ?? refunds.length) > refunds.length;

  return { ...aggregateTenderMix(tenders, refunds, dueTotal), truncated };
}

/** POS shift reconciliation rows in date range. */
export async function getShiftReconciliationReport(opts: {
  fromIso: string;
  toIso: string;
  locationId?: string;
}): Promise<{
  rows: ShiftReconciliationRow[];
  totals: {
    shifts: number;
    openShifts: number;
    varianceShifts: number;
    netVariance: number;
  };
  truncated: boolean;
}> {
  const supabase = await createClient();
  let query = supabase
    .from("pos_shifts")
    .select(
      "id, shift_no, status, opened_at, closed_at, opening_float, expected_cash, counted_cash, cash_difference, opened_by, locations(name)",
      { count: "exact" },
    )
    .gte("opened_at", opts.fromIso)
    .lt("opened_at", opts.toIso);

  if (opts.locationId) {
    query = query.eq("location_id", opts.locationId);
  }

  const { data, error, count } = await query
    .order("opened_at", { ascending: false })
    .limit(SALES_REPORT_LIMIT);

  if (error) throw fromDbError(error);

  const actorIds = [
    ...new Set((data ?? []).map((row) => row.opened_by).filter(Boolean)),
  ];
  const profileById = new Map<
    string,
    { full_name: string | null; username: string }
  >();
  if (actorIds.length > 0) {
    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, full_name, username")
      .in("id", actorIds);
    for (const p of profiles ?? []) {
      profileById.set(p.id, { full_name: p.full_name, username: p.username });
    }
  }

  const rows: ShiftReconciliationRow[] = (data ?? []).map((row) => {
    const location = one(row.locations as Nested<{ name: string }>);
    return {
      id: row.id,
      shiftNo: row.shift_no,
      status: row.status,
      locationName: location?.name ?? "",
      openedByName: profileLabel(profileById.get(row.opened_by)),
      openedAt: row.opened_at,
      closedAt: row.closed_at,
      openingFloat: Number(row.opening_float),
      expectedCash:
        row.expected_cash == null ? null : Number(row.expected_cash),
      countedCash: row.counted_cash == null ? null : Number(row.counted_cash),
      cashDifference:
        row.cash_difference == null ? null : Number(row.cash_difference),
    };
  });

  let openShifts = 0;
  let varianceShifts = 0;
  let netVariance = 0;
  for (const row of rows) {
    if (row.status === "open") openShifts += 1;
    if (row.cashDifference != null) {
      netVariance += row.cashDifference;
      if (Math.abs(row.cashDifference) >= 0.01) varianceShifts += 1;
    }
  }

  return {
    rows,
    totals: {
      shifts: rows.length,
      openShifts,
      varianceShifts,
      netVariance: round2(netVariance),
    },
    truncated: (count ?? rows.length) > rows.length,
  };
}

/** Unified POS returns and voided bills log. */
export async function getReturnsVoidsReport(opts: {
  fromIso: string;
  toIso: string;
  locationId?: string;
}): Promise<{
  rows: ReturnVoidRow[];
  totals: {
    events: number;
    returnCount: number;
    returnTotal: number;
    voidCount: number;
    voidTotal: number;
    totalReversal: number;
  };
  truncated: boolean;
}> {
  const supabase = await createClient();

  let returnsQuery = supabase
    .from("sales_returns")
    .select(
      "id, return_no, sale_id, reason, refund_total, created_at, processed_by, locations(name), sales(sale_no)",
      { count: "exact" },
    )
    .gte("created_at", opts.fromIso)
    .lt("created_at", opts.toIso);

  let voidsQuery = supabase
    .from("sales")
    .select(
      "id, sale_no, grand_total, void_reason, voided_at, voided_by, created_at, locations(name)",
      { count: "exact" },
    )
    .eq("status", "voided")
    .gte("voided_at", opts.fromIso)
    .lt("voided_at", opts.toIso);

  if (opts.locationId) {
    returnsQuery = returnsQuery.eq("location_id", opts.locationId);
    voidsQuery = voidsQuery.eq("location_id", opts.locationId);
  }

  const [returnsRes, voidsRes] = await Promise.all([
    returnsQuery
      .order("created_at", { ascending: false })
      .limit(SALES_REPORT_LIMIT),
    voidsQuery
      .order("voided_at", { ascending: false })
      .limit(SALES_REPORT_LIMIT),
  ]);

  if (returnsRes.error) throw fromDbError(returnsRes.error);
  if (voidsRes.error) throw fromDbError(voidsRes.error);

  const actorIds = [
    ...new Set(
      [
        ...(returnsRes.data ?? []).map((r) => r.processed_by),
        ...(voidsRes.data ?? []).map((v) => v.voided_by),
      ].filter((id): id is string => Boolean(id)),
    ),
  ];

  const profileById = new Map<
    string,
    { full_name: string | null; username: string }
  >();
  if (actorIds.length > 0) {
    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, full_name, username")
      .in("id", actorIds);
    for (const p of profiles ?? []) {
      profileById.set(p.id, { full_name: p.full_name, username: p.username });
    }
  }

  const returnRows: ReturnVoidRow[] = (returnsRes.data ?? []).map((row) => {
    const location = one(row.locations as Nested<{ name: string }>);
    const sale = one(row.sales as Nested<{ sale_no: string }>);
    return {
      id: `ret-${row.id}`,
      kind: "return",
      docNo: row.return_no,
      saleId: row.sale_id,
      saleNo: sale?.sale_no ?? "—",
      locationName: location?.name ?? "",
      actorName: profileLabel(profileById.get(row.processed_by)),
      reason: row.reason,
      amount: Number(row.refund_total),
      occurredAt: row.created_at,
    };
  });

  const voidRows: ReturnVoidRow[] = (voidsRes.data ?? []).map((row) => {
    const location = one(row.locations as Nested<{ name: string }>);
    return {
      id: `void-${row.id}`,
      kind: "void",
      docNo: row.sale_no,
      saleId: row.id,
      saleNo: row.sale_no,
      locationName: location?.name ?? "",
      actorName: profileLabel(
        row.voided_by ? profileById.get(row.voided_by) : undefined,
      ),
      reason: row.void_reason?.trim() || "—",
      amount: Number(row.grand_total),
      occurredAt: row.voided_at ?? row.created_at,
    };
  });

  const rows = [...returnRows, ...voidRows].sort((a, b) =>
    b.occurredAt.localeCompare(a.occurredAt),
  );
  const returnTotal = round2(
    returnRows.reduce((sum, row) => sum + row.amount, 0),
  );
  const voidTotal = round2(voidRows.reduce((sum, row) => sum + row.amount, 0));

  return {
    rows,
    totals: {
      events: rows.length,
      returnCount: returnRows.length,
      returnTotal,
      voidCount: voidRows.length,
      voidTotal,
      totalReversal: round2(returnTotal + voidTotal),
    },
    truncated:
      (returnsRes.count ?? returnRows.length) > returnRows.length ||
      (voidsRes.count ?? voidRows.length) > voidRows.length,
  };
}

/** Purchase register over direct purchase invoices and PO goods receipts. */
export async function getPurchaseRegisterReport(opts: {
  startDay: string;
  endDay: string;
  locationId?: string;
}): Promise<{
  rows: PurchaseRegisterRow[];
  totals: PurchaseRegisterTotals;
  truncated: boolean;
}> {
  const supabase = await createClient();
  let query = supabase
    .from("goods_receipts")
    .select(
      "id, grn_no, source, status, receipt_date, supplier_invoice_no, freight_cost, duty_cost, other_charges, suppliers(name, gstin), locations(name), goods_receipt_items(ordered_qty, accepted_qty, damaged_qty, unit_cost)",
      { count: "exact" },
    )
    .gte("receipt_date", opts.startDay)
    .lte("receipt_date", opts.endDay);

  if (opts.locationId) {
    query = query.eq("location_id", opts.locationId);
  }

  const { data, error, count } = await query
    .order("receipt_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(SALES_REPORT_LIMIT);

  if (error) throw fromDbError(error);

  const rows: PurchaseRegisterRow[] = (data ?? []).map((row) => {
    const supplier = one(
      row.suppliers as Nested<{ name: string; gstin: string | null }>,
    );
    const location = one(row.locations as Nested<{ name: string }>);
    const items = (row.goods_receipt_items ?? []) as {
      ordered_qty: number;
      accepted_qty: number;
      damaged_qty: number;
      unit_cost: number;
    }[];

    const acceptedQty = items.reduce((sum, item) => sum + item.accepted_qty, 0);
    const damagedQty = items.reduce((sum, item) => sum + item.damaged_qty, 0);
    const subtotal = round2(
      items.reduce(
        (sum, item) => sum + item.ordered_qty * Number(item.unit_cost),
        0,
      ),
    );
    const landedCharges = round2(
      Number(row.freight_cost ?? 0) +
        Number(row.duty_cost ?? 0) +
        Number(row.other_charges ?? 0),
    );

    return {
      id: row.id,
      docNo: row.grn_no,
      source: row.source === "direct_invoice" ? "direct_invoice" : "po_receipt",
      status: row.status,
      supplierName: supplier?.name ?? "",
      supplierGstin: supplier?.gstin ?? null,
      supplierInvoiceNo: row.supplier_invoice_no,
      locationName: location?.name ?? "",
      receiptDate: row.receipt_date,
      acceptedQty,
      damagedQty,
      subtotal,
      landedCharges,
      total: round2(subtotal + landedCharges),
    };
  });

  // Cancelled drafts moved no stock and are excluded from monetary totals.
  const active = rows.filter((row) => row.status !== "cancelled");
  const totals: PurchaseRegisterTotals = {
    count: active.length,
    acceptedQty: active.reduce((sum, row) => sum + row.acceptedQty, 0),
    damagedQty: active.reduce((sum, row) => sum + row.damagedQty, 0),
    subtotal: round2(active.reduce((sum, row) => sum + row.subtotal, 0)),
    landedCharges: round2(
      active.reduce((sum, row) => sum + row.landedCharges, 0),
    ),
    total: round2(active.reduce((sum, row) => sum + row.total, 0)),
  };

  return {
    rows,
    totals,
    truncated: (count ?? rows.length) > rows.length,
  };
}
