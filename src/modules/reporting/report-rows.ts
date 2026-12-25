import { istDayKey } from "@/lib/date-range";
import { formatDateTime } from "@/lib/format";
import { movementTypeLabel } from "@/lib/movements";
import type { ExportColumn, ExportRow } from "./export";

/** The fields the valuation needs; `BalanceRow` satisfies it structurally. */
export type ValuationSourceRow = {
  variantId: string;
  locationId: string;
  sku: string;
  productName: string;
  variantName: string;
  locationCode: string;
  locationName: string;
  classification: string;
  onHand: number;
  reserved: number;
  avgUnitCost: number;
};

export type StockValuationRow = {
  variantId: string;
  sku: string;
  productName: string;
  variantName: string;
  locationCode: string;
  locationName: string;
  sellable: number;
  reserved: number;
  available: number;
  nonSellable: number;
  avgUnitCost: number;
  value: number;
};

export type StockValuationTotals = {
  sellable: number;
  reserved: number;
  available: number;
  nonSellable: number;
  value: number;
};

export type StockValuationReport = {
  rows: StockValuationRow[];
  totals: StockValuationTotals;
  /** True when the balance read hit its cap, so the totals are incomplete. */
  truncated: boolean;
};

export const STOCK_VALUATION_COLUMNS: ExportColumn[] = [
  { key: "sku", header: "SKU" },
  { key: "productName", header: "Product" },
  { key: "variantName", header: "Variant" },
  { key: "locationCode", header: "Location code" },
  { key: "locationName", header: "Location" },
  { key: "sellable", header: "Sellable" },
  { key: "reserved", header: "Reserved" },
  { key: "available", header: "Available" },
  { key: "nonSellable", header: "Non-sellable" },
  { key: "avgUnitCost", header: "Avg unit cost" },
  { key: "value", header: "Value (INR)" },
];

function round2(value: number) {
  return Math.round(value * 100) / 100;
}

/**
 * Value is every classification's on-hand at its moving average cost. The
 * displayed unit cost is weighted across all owned units, so it is informational;
 * the value column is the authoritative sum.
 */
export function aggregateStockValuation(
  balances: readonly ValuationSourceRow[],
): StockValuationRow[] {
  const byKey = new Map<string, StockValuationRow>();

  for (const balance of balances) {
    const key = `${balance.variantId}:${balance.locationId}`;
    let row = byKey.get(key);
    if (!row) {
      row = {
        variantId: balance.variantId,
        sku: balance.sku,
        productName: balance.productName,
        variantName: balance.variantName,
        locationCode: balance.locationCode,
        locationName: balance.locationName,
        sellable: 0,
        reserved: 0,
        available: 0,
        nonSellable: 0,
        avgUnitCost: 0,
        value: 0,
      };
      byKey.set(key, row);
    }

    if (balance.classification === "sellable") {
      row.sellable += balance.onHand;
      row.reserved += balance.reserved;
    } else {
      row.nonSellable += balance.onHand;
    }
    row.value += balance.onHand * balance.avgUnitCost;
  }

  return [...byKey.values()]
    .map((row) => {
      const units = row.sellable + row.nonSellable;
      return {
        ...row,
        available: row.sellable - row.reserved,
        avgUnitCost: units > 0 ? row.value / units : 0,
        value: round2(row.value),
      };
    })
    .sort(
      (a, b) =>
        a.sku.localeCompare(b.sku) ||
        a.locationCode.localeCompare(b.locationCode),
    );
}

export function summariseStockValuation(
  rows: readonly StockValuationRow[],
): StockValuationTotals {
  const totals = rows.reduce(
    (sum, row) => ({
      sellable: sum.sellable + row.sellable,
      reserved: sum.reserved + row.reserved,
      available: sum.available + row.available,
      nonSellable: sum.nonSellable + row.nonSellable,
      value: sum.value + row.value,
    }),
    { sellable: 0, reserved: 0, available: 0, nonSellable: 0, value: 0 },
  );
  return { ...totals, value: round2(totals.value) };
}

/** The fields the movement export needs; `MovementRow` satisfies it. */
export type MovementReportSource = {
  createdAt: string;
  movementType: string;
  referenceType?: string | null;
  sku: string;
  variantName: string;
  batchNo: string | null;
  classification: string;
  signedQty: number;
  locationName: string;
  sourceLocationName: string;
  destinationLocationName: string;
  referenceNo: string | null;
  reason: string | null;
};

export const MOVEMENT_REPORT_COLUMNS: ExportColumn[] = [
  { key: "createdAt", header: "When (IST)" },
  { key: "movementType", header: "Type" },
  { key: "sku", header: "SKU" },
  { key: "product", header: "Product" },
  { key: "batchNo", header: "Batch" },
  { key: "classification", header: "Class" },
  { key: "signedQty", header: "Qty" },
  { key: "locationName", header: "Location" },
  { key: "sourceLocationName", header: "From" },
  { key: "destinationLocationName", header: "To" },
  { key: "referenceNo", header: "Reference" },
  { key: "reason", header: "Reason" },
];

export function movementExportRows(
  movements: readonly MovementReportSource[],
): ExportRow[] {
  return movements.map((movement) => ({
    createdAt: formatDateTime(movement.createdAt),
    movementType: movementTypeLabel(
      movement.movementType,
      movement.referenceType,
    ),
    sku: movement.sku,
    product: movement.variantName,
    batchNo: movement.batchNo,
    classification: movement.classification,
    signedQty: movement.signedQty,
    locationName: movement.locationName,
    sourceLocationName: movement.sourceLocationName,
    destinationLocationName: movement.destinationLocationName,
    referenceNo: movement.referenceNo,
    reason: movement.reason,
  }));
}

// ---------------------------------------------------------------------------
// POS Sales summary (by IST day)
// ---------------------------------------------------------------------------

export type SaleReportSource = {
  createdAt: string;
  status: string;
  discountTotal: number;
  taxableTotal: number;
  gstTotal: number;
  grandTotal: number;
  dueTotal: number;
};

export type SaleReturnReportSource = {
  createdAt: string;
  refundTotal: number;
};

export type DailySalesRow = {
  day: string;
  bills: number;
  voidedBills: number;
  discountTotal: number;
  taxableTotal: number;
  gstTotal: number;
  grossSales: number;
  refundTotal: number;
  netSales: number;
  dueTotal: number;
};

export type SalesReportTotals = {
  bills: number;
  voidedBills: number;
  discountTotal: number;
  taxableTotal: number;
  gstTotal: number;
  grossSales: number;
  refundTotal: number;
  netSales: number;
  dueTotal: number;
  avgBill: number;
};

export const SALES_REPORT_COLUMNS: ExportColumn[] = [
  { key: "day", header: "Date (IST)" },
  { key: "bills", header: "Bills" },
  { key: "voidedBills", header: "Voided" },
  { key: "discountTotal", header: "Discounts (INR)" },
  { key: "taxableTotal", header: "Taxable (INR)" },
  { key: "gstTotal", header: "GST (INR)" },
  { key: "grossSales", header: "Gross sales (INR)" },
  { key: "refundTotal", header: "Refunds (INR)" },
  { key: "netSales", header: "Net sales (INR)" },
  { key: "dueTotal", header: "Due (INR)" },
];

export function aggregateSalesByDay(
  sales: readonly SaleReportSource[],
  returns: readonly SaleReturnReportSource[],
): { rows: DailySalesRow[]; totals: SalesReportTotals } {
  const byDay = new Map<string, DailySalesRow>();

  function bucket(day: string): DailySalesRow {
    let row = byDay.get(day);
    if (!row) {
      row = {
        day,
        bills: 0,
        voidedBills: 0,
        discountTotal: 0,
        taxableTotal: 0,
        gstTotal: 0,
        grossSales: 0,
        refundTotal: 0,
        netSales: 0,
        dueTotal: 0,
      };
      byDay.set(day, row);
    }
    return row;
  }

  for (const sale of sales) {
    const row = bucket(istDayKey(sale.createdAt));
    if (sale.status === "voided") {
      row.voidedBills += 1;
      continue;
    }
    if (sale.status !== "completed") continue;
    row.bills += 1;
    row.discountTotal += sale.discountTotal;
    row.taxableTotal += sale.taxableTotal;
    row.gstTotal += sale.gstTotal;
    row.grossSales += sale.grandTotal;
    row.dueTotal += sale.dueTotal;
  }

  for (const ret of returns) {
    const row = bucket(istDayKey(ret.createdAt));
    row.refundTotal += ret.refundTotal;
  }

  const rows = [...byDay.values()]
    .map((row) => ({
      ...row,
      discountTotal: round2(row.discountTotal),
      taxableTotal: round2(row.taxableTotal),
      gstTotal: round2(row.gstTotal),
      grossSales: round2(row.grossSales),
      refundTotal: round2(row.refundTotal),
      netSales: round2(row.grossSales - row.refundTotal),
      dueTotal: round2(row.dueTotal),
    }))
    .sort((a, b) => b.day.localeCompare(a.day));

  const totals = rows.reduce(
    (sum, row) => ({
      bills: sum.bills + row.bills,
      voidedBills: sum.voidedBills + row.voidedBills,
      discountTotal: sum.discountTotal + row.discountTotal,
      taxableTotal: sum.taxableTotal + row.taxableTotal,
      gstTotal: sum.gstTotal + row.gstTotal,
      grossSales: sum.grossSales + row.grossSales,
      refundTotal: sum.refundTotal + row.refundTotal,
      netSales: sum.netSales + row.netSales,
      dueTotal: sum.dueTotal + row.dueTotal,
      avgBill: 0,
    }),
    {
      bills: 0,
      voidedBills: 0,
      discountTotal: 0,
      taxableTotal: 0,
      gstTotal: 0,
      grossSales: 0,
      refundTotal: 0,
      netSales: 0,
      dueTotal: 0,
      avgBill: 0,
    },
  );

  return {
    rows,
    totals: {
      ...totals,
      discountTotal: round2(totals.discountTotal),
      taxableTotal: round2(totals.taxableTotal),
      gstTotal: round2(totals.gstTotal),
      grossSales: round2(totals.grossSales),
      refundTotal: round2(totals.refundTotal),
      netSales: round2(totals.netSales),
      dueTotal: round2(totals.dueTotal),
      avgBill: totals.bills > 0 ? round2(totals.grossSales / totals.bills) : 0,
    },
  };
}

// ---------------------------------------------------------------------------
// POS Item sales (by variant)
// ---------------------------------------------------------------------------

export type ItemSaleSource = {
  variantId: string;
  sku: string;
  productName: string;
  variantName: string;
  qty: number;
  discountAmount: number;
  taxableValue: number;
  gstAmount: number;
  lineTotal: number;
  costAmount: number;
};

export type ItemSalesRow = {
  variantId: string;
  sku: string;
  productName: string;
  variantName: string;
  qty: number;
  discountAmount: number;
  taxableValue: number;
  gstAmount: number;
  revenue: number;
  costAmount: number;
  margin: number;
  marginPct: number | null;
};

export type ItemSalesTotals = {
  skus: number;
  qty: number;
  discountAmount: number;
  taxableValue: number;
  gstAmount: number;
  revenue: number;
  costAmount: number;
  margin: number;
};

export const ITEM_SALES_COLUMNS: ExportColumn[] = [
  { key: "sku", header: "SKU" },
  { key: "productName", header: "Product" },
  { key: "variantName", header: "Variant" },
  { key: "qty", header: "Qty sold" },
  { key: "discountAmount", header: "Discounts (INR)" },
  { key: "taxableValue", header: "Taxable (INR)" },
  { key: "gstAmount", header: "GST (INR)" },
  { key: "revenue", header: "Revenue (INR)" },
  { key: "costAmount", header: "Cost (INR)" },
  { key: "margin", header: "Margin ex-GST (INR)" },
];

export function aggregateItemSales(lines: readonly ItemSaleSource[]): {
  rows: ItemSalesRow[];
  totals: ItemSalesTotals;
} {
  const byVariant = new Map<string, ItemSalesRow>();

  for (const line of lines) {
    let row = byVariant.get(line.variantId);
    if (!row) {
      row = {
        variantId: line.variantId,
        sku: line.sku,
        productName: line.productName,
        variantName: line.variantName,
        qty: 0,
        discountAmount: 0,
        taxableValue: 0,
        gstAmount: 0,
        revenue: 0,
        costAmount: 0,
        margin: 0,
        marginPct: null,
      };
      byVariant.set(line.variantId, row);
    }

    row.qty += line.qty;
    row.discountAmount += line.discountAmount;
    row.taxableValue += line.taxableValue;
    row.gstAmount += line.gstAmount;
    row.revenue += line.lineTotal;
    row.costAmount += line.costAmount;
  }

  const rows = [...byVariant.values()]
    .map((row) => {
      const taxable = round2(row.taxableValue);
      const cost = round2(row.costAmount);
      const margin = round2(taxable - cost);
      return {
        ...row,
        discountAmount: round2(row.discountAmount),
        taxableValue: taxable,
        gstAmount: round2(row.gstAmount),
        revenue: round2(row.revenue),
        costAmount: cost,
        margin,
        marginPct: taxable > 0 ? round2((margin / taxable) * 100) : null,
      };
    })
    .sort((a, b) => b.revenue - a.revenue || a.sku.localeCompare(b.sku));

  const totals = rows.reduce(
    (sum, row) => ({
      skus: sum.skus + 1,
      qty: sum.qty + row.qty,
      discountAmount: sum.discountAmount + row.discountAmount,
      taxableValue: sum.taxableValue + row.taxableValue,
      gstAmount: sum.gstAmount + row.gstAmount,
      revenue: sum.revenue + row.revenue,
      costAmount: sum.costAmount + row.costAmount,
      margin: sum.margin + row.margin,
    }),
    {
      skus: 0,
      qty: 0,
      discountAmount: 0,
      taxableValue: 0,
      gstAmount: 0,
      revenue: 0,
      costAmount: 0,
      margin: 0,
    },
  );

  return {
    rows,
    totals: {
      ...totals,
      discountAmount: round2(totals.discountAmount),
      taxableValue: round2(totals.taxableValue),
      gstAmount: round2(totals.gstAmount),
      revenue: round2(totals.revenue),
      costAmount: round2(totals.costAmount),
      margin: round2(totals.margin),
    },
  };
}

// ---------------------------------------------------------------------------
// GST slab summary (by GST rate + HSN)
// ---------------------------------------------------------------------------

export type GstLineSource = {
  gstRate: number;
  hsnCode: string | null;
  qty: number;
  taxableValue: number;
  gstAmount: number;
  lineTotal: number;
};

export type GstSlabRow = {
  key: string;
  gstRate: number;
  hsnCode: string;
  qty: number;
  taxableValue: number;
  cgst: number;
  sgst: number;
  gstAmount: number;
  grossValue: number;
};

export type GstSummaryTotals = {
  qty: number;
  taxableValue: number;
  cgst: number;
  sgst: number;
  gstAmount: number;
  grossValue: number;
};

export const GST_REPORT_COLUMNS: ExportColumn[] = [
  { key: "gstRate", header: "GST rate (%)" },
  { key: "hsnCode", header: "HSN" },
  { key: "qty", header: "Qty" },
  { key: "taxableValue", header: "Taxable (INR)" },
  { key: "cgst", header: "CGST (INR)" },
  { key: "sgst", header: "SGST (INR)" },
  { key: "gstAmount", header: "Total GST (INR)" },
  { key: "grossValue", header: "Gross (INR)" },
];

export function aggregateGstSummary(lines: readonly GstLineSource[]): {
  rows: GstSlabRow[];
  totals: GstSummaryTotals;
} {
  const byKey = new Map<string, GstSlabRow>();

  for (const line of lines) {
    const hsnCode = line.hsnCode?.trim() || "—";
    const key = `${line.gstRate}:${hsnCode}`;
    let row = byKey.get(key);
    if (!row) {
      row = {
        key,
        gstRate: line.gstRate,
        hsnCode,
        qty: 0,
        taxableValue: 0,
        cgst: 0,
        sgst: 0,
        gstAmount: 0,
        grossValue: 0,
      };
      byKey.set(key, row);
    }

    row.qty += line.qty;
    row.taxableValue += line.taxableValue;
    row.gstAmount += line.gstAmount;
    row.grossValue += line.lineTotal;
  }

  const rows = [...byKey.values()]
    .map((row) => {
      const gst = round2(row.gstAmount);
      const cgst = round2(gst / 2);
      const sgst = round2(gst - cgst);
      return {
        ...row,
        taxableValue: round2(row.taxableValue),
        cgst,
        sgst,
        gstAmount: gst,
        grossValue: round2(row.grossValue),
      };
    })
    .sort(
      (a, b) => a.gstRate - b.gstRate || a.hsnCode.localeCompare(b.hsnCode),
    );

  const totals = rows.reduce(
    (sum, row) => ({
      qty: sum.qty + row.qty,
      taxableValue: sum.taxableValue + row.taxableValue,
      cgst: sum.cgst + row.cgst,
      sgst: sum.sgst + row.sgst,
      gstAmount: sum.gstAmount + row.gstAmount,
      grossValue: sum.grossValue + row.grossValue,
    }),
    {
      qty: 0,
      taxableValue: 0,
      cgst: 0,
      sgst: 0,
      gstAmount: 0,
      grossValue: 0,
    },
  );

  return {
    rows,
    totals: {
      ...totals,
      taxableValue: round2(totals.taxableValue),
      cgst: round2(totals.cgst),
      sgst: round2(totals.sgst),
      gstAmount: round2(totals.gstAmount),
      grossValue: round2(totals.grossValue),
    },
  };
}

// ---------------------------------------------------------------------------
// Payment tender mix
// ---------------------------------------------------------------------------

export type TenderSource = { method: string; amount: number };

export type TenderMixRow = {
  method: string;
  label: string;
  paymentCount: number;
  collected: number;
  refunded: number;
  net: number;
  sharePct: number;
};

export type TenderMixTotals = {
  collected: number;
  refunded: number;
  net: number;
  dueTotal: number;
};

export const TENDER_REPORT_COLUMNS: ExportColumn[] = [
  { key: "label", header: "Method" },
  { key: "paymentCount", header: "Payments" },
  { key: "collected", header: "Collected (INR)" },
  { key: "refunded", header: "Refunded (INR)" },
  { key: "net", header: "Net (INR)" },
  { key: "sharePct", header: "Share (%)" },
];

function methodLabel(method: string) {
  const lower = method.trim().toLowerCase();
  if (lower === "upi") return "UPI";
  if (lower === "cod") return "COD";
  if (lower === "mwallet") return "MWallet";
  if (lower === "mcoins") return "MCoins";
  return lower.charAt(0).toUpperCase() + lower.slice(1).replaceAll("_", " ");
}

export function aggregateTenderMix(
  tenders: readonly TenderSource[],
  refundTenders: readonly TenderSource[],
  dueTotal = 0,
): { rows: TenderMixRow[]; totals: TenderMixTotals } {
  const byMethod = new Map<
    string,
    {
      method: string;
      label: string;
      paymentCount: number;
      collected: number;
      refunded: number;
    }
  >();

  function bucket(rawMethod: string) {
    const method = rawMethod.trim().toLowerCase() || "other";
    let row = byMethod.get(method);
    if (!row) {
      row = {
        method,
        label: methodLabel(method),
        paymentCount: 0,
        collected: 0,
        refunded: 0,
      };
      byMethod.set(method, row);
    }
    return row;
  }

  for (const tender of tenders) {
    const row = bucket(tender.method);
    row.paymentCount += 1;
    row.collected += tender.amount;
  }

  for (const ret of refundTenders) {
    const row = bucket(ret.method);
    row.refunded += ret.amount;
  }

  const interim = [...byMethod.values()].map((row) => {
    const collected = round2(row.collected);
    const refunded = round2(row.refunded);
    return { ...row, collected, refunded, net: round2(collected - refunded) };
  });

  const netTotal = round2(interim.reduce((sum, row) => sum + row.net, 0));
  const collectedTotal = round2(
    interim.reduce((sum, row) => sum + row.collected, 0),
  );
  const refundedTotal = round2(
    interim.reduce((sum, row) => sum + row.refunded, 0),
  );

  const rows: TenderMixRow[] = interim
    .map((row) => ({
      ...row,
      sharePct:
        collectedTotal > 0 ? round2((row.collected / collectedTotal) * 100) : 0,
    }))
    .sort((a, b) => b.net - a.net || a.label.localeCompare(b.label));

  return {
    rows,
    totals: {
      collected: collectedTotal,
      refunded: refundedTotal,
      net: netTotal,
      dueTotal: round2(dueTotal),
    },
  };
}

// ---------------------------------------------------------------------------
// Shift reconciliation
// ---------------------------------------------------------------------------

export type ShiftReconciliationRow = {
  id: string;
  shiftNo: string;
  status: string;
  locationName: string;
  openedByName: string;
  openedAt: string;
  closedAt: string | null;
  openingFloat: number;
  expectedCash: number | null;
  countedCash: number | null;
  cashDifference: number | null;
};

export const SHIFT_REPORT_COLUMNS: ExportColumn[] = [
  { key: "shiftNo", header: "Shift" },
  { key: "status", header: "Status" },
  { key: "locationName", header: "Location" },
  { key: "openedByName", header: "Opened by" },
  { key: "openedAt", header: "Opened (IST)" },
  { key: "closedAt", header: "Closed (IST)" },
  { key: "openingFloat", header: "Opening float (INR)" },
  { key: "expectedCash", header: "Expected cash (INR)" },
  { key: "countedCash", header: "Counted cash (INR)" },
  { key: "cashDifference", header: "Variance (INR)" },
];

export function shiftExportRows(
  rows: readonly ShiftReconciliationRow[],
): ExportRow[] {
  return rows.map((row) => ({
    shiftNo: row.shiftNo,
    status: row.status,
    locationName: row.locationName,
    openedByName: row.openedByName,
    openedAt: formatDateTime(row.openedAt),
    closedAt: row.closedAt ? formatDateTime(row.closedAt) : "",
    openingFloat: row.openingFloat,
    expectedCash: row.expectedCash,
    countedCash: row.countedCash,
    cashDifference: row.cashDifference,
  }));
}

// ---------------------------------------------------------------------------
// Returns & voids log
// ---------------------------------------------------------------------------

export type ReturnVoidChannel = {
  method: string;
  amount: number;
};

export type ReturnVoidRow = {
  id: string;
  kind: "return" | "void";
  docNo: string;
  saleId: string;
  saleNo: string;
  locationName: string;
  actorName: string;
  reason: string;
  amount: number;
  channels: ReturnVoidChannel[];
  occurredAt: string;
};

export function returnChannelLabel(method: string) {
  switch (method) {
    case "cash":
      return "Cash";
    case "upi":
      return "UPI";
    case "card":
      return "Card";
    case "mwallet":
      return "MWallet";
    case "mcoins":
      return "MCoins";
    default:
      return method;
  }
}

export const RETURNS_VOIDS_COLUMNS: ExportColumn[] = [
  { key: "occurredAt", header: "When (IST)" },
  { key: "kind", header: "Type" },
  { key: "docNo", header: "Document" },
  { key: "saleNo", header: "Bill" },
  { key: "locationName", header: "Location" },
  { key: "actorName", header: "By" },
  { key: "reason", header: "Reason" },
  { key: "channels", header: "Refund channel" },
  { key: "amount", header: "Amount (INR)" },
];

export function returnVoidExportRows(
  rows: readonly ReturnVoidRow[],
): ExportRow[] {
  return rows.map((row) => ({
    occurredAt: formatDateTime(row.occurredAt),
    kind: row.kind === "void" ? "Void" : "Return",
    docNo: row.docNo,
    saleNo: row.saleNo,
    locationName: row.locationName,
    actorName: row.actorName,
    reason: row.reason,
    channels:
      row.channels
        .map(
          (channel) =>
            `${returnChannelLabel(channel.method)} ${channel.amount.toFixed(2)}`,
        )
        .join(" + ") || "—",
    amount: row.amount,
  }));
}

// ---------------------------------------------------------------------------
// Purchase register (direct invoices + GRNs)
// ---------------------------------------------------------------------------

export type PurchaseRegisterRow = {
  id: string;
  docNo: string;
  source: "po_receipt" | "direct_invoice";
  status: string;
  supplierName: string;
  supplierGstin: string | null;
  supplierInvoiceNo: string | null;
  locationName: string;
  receiptDate: string;
  acceptedQty: number;
  damagedQty: number;
  subtotal: number;
  landedCharges: number;
  total: number;
};

export type PurchaseRegisterTotals = {
  count: number;
  acceptedQty: number;
  damagedQty: number;
  subtotal: number;
  landedCharges: number;
  total: number;
};

export const PURCHASE_REGISTER_COLUMNS: ExportColumn[] = [
  { key: "receiptDate", header: "Receipt date" },
  { key: "docNo", header: "Document" },
  { key: "source", header: "Source" },
  { key: "status", header: "Status" },
  { key: "supplierName", header: "Supplier" },
  { key: "supplierGstin", header: "GSTIN" },
  { key: "supplierInvoiceNo", header: "Supplier inv no." },
  { key: "locationName", header: "Location" },
  { key: "acceptedQty", header: "Accepted" },
  { key: "damagedQty", header: "Damaged" },
  { key: "subtotal", header: "Subtotal (INR)" },
  { key: "landedCharges", header: "Landed charges (INR)" },
  { key: "total", header: "Total (INR)" },
];

export function purchaseRegisterExportRows(
  rows: readonly PurchaseRegisterRow[],
): ExportRow[] {
  return rows.map((row) => ({
    ...row,
    source: row.source === "direct_invoice" ? "Direct invoice" : "PO receipt",
    supplierGstin: row.supplierGstin ?? "",
    supplierInvoiceNo: row.supplierInvoiceNo ?? "",
  }));
}

// ---------------------------------------------------------------------------
// Wallet & Loyalty report
// ---------------------------------------------------------------------------

export type LoyaltyActivityReportRow = {
  id: string;
  kind: "sale" | "return";
  docNo: string;
  saleId: string;
  method: "mwallet" | "mcoins";
  methodLabel: string;
  amount: number;
  customerName: string;
  customerPhone: string | null;
  memberCode: string | null;
  createdAt: string;
};

export type LoyaltyReportTotals = {
  mwalletRedeemed: number;
  mwalletRefunded: number;
  netMwallet: number;
  mcoinsRedeemed: number;
  transactionsCount: number;
};

export const LOYALTY_REPORT_COLUMNS: ExportColumn[] = [
  { key: "createdAt", header: "Date / time" },
  { key: "docNo", header: "Document" },
  { key: "kind", header: "Type" },
  { key: "methodLabel", header: "Method" },
  { key: "customerName", header: "Customer" },
  { key: "customerPhone", header: "Phone" },
  { key: "memberCode", header: "Member ID" },
  { key: "amount", header: "Amount (INR)" },
];

// ---------------------------------------------------------------------------
// Associate & Coupon performance report
// ---------------------------------------------------------------------------

export type AssociatePerformanceRow = {
  associateName: string;
  billsCount: number;
  qtySold: number;
  grossSales: number;
  returnsTotal: number;
  netSales: number;
  discountTotal: number;
  avgBill: number;
  monthlyTarget: number;
  targetPct: number | null;
  commissionRatePct: number;
  bonusRatePct: number;
  bonusEarned: boolean;
  commissionEarned: number;
};

export type CouponPerformanceRow = {
  couponCode: string;
  billsCount: number;
  discountTotal: number;
  grossSales: number;
};

export const ASSOCIATE_REPORT_COLUMNS: ExportColumn[] = [
  { key: "associateName", header: "Sales associate" },
  { key: "billsCount", header: "Bills" },
  { key: "qtySold", header: "Units sold" },
  { key: "grossSales", header: "Gross sales (INR)" },
  { key: "returnsTotal", header: "Returns (INR)" },
  { key: "netSales", header: "Net sales (INR)" },
  { key: "discountTotal", header: "Discounts (INR)" },
  { key: "avgBill", header: "Avg bill (INR)" },
  { key: "monthlyTarget", header: "Monthly target (INR)" },
  { key: "targetPct", header: "Target %" },
  { key: "commissionRatePct", header: "Base rate %" },
  { key: "bonusRatePct", header: "Bonus rate %" },
  { key: "commissionEarned", header: "Commission earned (INR)" },
];

// ---------------------------------------------------------------------------
// Customer Due / Credit Aging report
// ---------------------------------------------------------------------------

export type DueAgingRow = {
  saleId: string;
  saleNo: string;
  createdAt: string;
  ageDays: number;
  bucket: "0-7d" | "8-30d" | "30+d";
  customerName: string;
  customerPhone: string | null;
  locationLabel: string;
  grandTotal: number;
  paidTotal: number;
  dueTotal: number;
};

export type DueAgingTotals = {
  openBills: number;
  dueTotal: number;
  bucket0to7: number;
  bucket8to30: number;
  bucket30Plus: number;
};

export const DUES_AGING_COLUMNS: ExportColumn[] = [
  { key: "saleNo", header: "Bill no." },
  { key: "createdAt", header: "Bill date" },
  { key: "ageDays", header: "Age (days)" },
  { key: "bucket", header: "Bucket" },
  { key: "customerName", header: "Customer" },
  { key: "customerPhone", header: "Phone" },
  { key: "locationLabel", header: "Location" },
  { key: "grandTotal", header: "Bill total (INR)" },
  { key: "paidTotal", header: "Paid (INR)" },
  { key: "dueTotal", header: "Balance due (INR)" },
];

// ---------------------------------------------------------------------------
// Inter-branch Transfer summary report
// ---------------------------------------------------------------------------

export type TransferSummaryRow = {
  id: string;
  transferNo: string;
  status: string;
  fromLabel: string;
  toLabel: string;
  createdAt: string;
  dispatchedAt: string | null;
  receivedAt: string | null;
  requestedQty: number;
  dispatchedQty: number;
  receivedQty: number;
  discrepancyQty: number;
  estimatedValue: number;
};

export type TransferSummaryTotals = {
  count: number;
  requestedQty: number;
  dispatchedQty: number;
  receivedQty: number;
  discrepancyQty: number;
  estimatedValue: number;
};

export const TRANSFER_REPORT_COLUMNS: ExportColumn[] = [
  { key: "transferNo", header: "Transfer no." },
  { key: "status", header: "Status" },
  { key: "fromLabel", header: "From" },
  { key: "toLabel", header: "To" },
  { key: "createdAt", header: "Created" },
  { key: "requestedQty", header: "Requested" },
  { key: "dispatchedQty", header: "Dispatched" },
  { key: "receivedQty", header: "Received" },
  { key: "discrepancyQty", header: "Discrepancy" },
  { key: "estimatedValue", header: "Est. value (INR)" },
];

// ---------------------------------------------------------------------------
// Dead stock & Category/Brand rollup
// ---------------------------------------------------------------------------

export type CategoryValuationRow = {
  categoryName: string;
  skuCount: number;
  sellableQty: number;
  value: number;
  sharePct: number;
};

export type DeadStockRow = {
  sku: string;
  productName: string;
  locationCode: string;
  locationName: string;
  sellable: number;
  value: number;
};

// ---------------------------------------------------------------------------
// Stock conversions (Tester / GWP / Sample)
// ---------------------------------------------------------------------------

export type ConversionReportRow = {
  id: string;
  conversionId: string;
  conversionNo: string;
  status: string;
  locationLabel: string;
  sku: string;
  productName: string;
  batchNo: string;
  toClassification: string;
  qty: number;
  reason: string;
  requestedByName: string;
  submittedAt: string;
  approvedAt: string | null;
};

export type ConversionReportTotals = {
  documents: number;
  lines: number;
  postedQty: number;
  testerQty: number;
  gwpQty: number;
  sampleQty: number;
  pendingQty: number;
};

export const CONVERSION_REPORT_COLUMNS: ExportColumn[] = [
  { key: "conversionNo", header: "Document" },
  { key: "status", header: "Status" },
  { key: "locationLabel", header: "Location" },
  { key: "sku", header: "SKU" },
  { key: "productName", header: "Product" },
  { key: "batchNo", header: "Batch" },
  { key: "toClassification", header: "Converted to" },
  { key: "qty", header: "Qty" },
  { key: "reason", header: "Reason" },
  { key: "requestedByName", header: "Submitted by" },
  { key: "submittedAt", header: "Submitted at" },
  { key: "approvedAt", header: "Approved at" },
];

// ---------------------------------------------------------------------------
// Item quantity sold by location
// ---------------------------------------------------------------------------

export type ItemQtyLocation = {
  id: string;
  code: string;
  name: string;
  totalQty: number;
};

export type ItemQtyByLocationRow = {
  variantId: string;
  sku: string;
  productName: string;
  variantName: string;
  totalQty: number;
  byLocation: Record<string, number>;
};

// ---------------------------------------------------------------------------
// End-of-Day (EOD) Owner Digest
// ---------------------------------------------------------------------------

export type EodBranchRow = {
  locationId: string;
  locationCode: string;
  locationName: string;
  billsCount: number;
  grossSales: number;
  discountTotal: number;
  returnsTotal: number;
  netSales: number;
  voidCount: number;
  voidTotal: number;
  dueTotal: number;
  cashVariance: number;
  closedShifts: number;
  openShifts: number;
};

export type EodTenderTotals = {
  cash: number;
  upi: number;
  card: number;
  mwallet: number;
  mcoins: number;
  other: number;
};

export type EodDigestReport = {
  day: string;
  branches: EodBranchRow[];
  tenders: EodTenderTotals;
  totals: {
    billsCount: number;
    grossSales: number;
    discountTotal: number;
    returnsTotal: number;
    netSales: number;
    voidCount: number;
    voidTotal: number;
    dueTotal: number;
    cashVariance: number;
    expiring30Count: number;
  };
  online: {
    ordersCount: number;
    pendingCount: number;
    total: number;
    paymentBreakdown: Array<{ method: string; total: number }>;
  } | null;
  whatsappText: string;
};

// ---------------------------------------------------------------------------
// Gross Margin & Brand Profitability Report
// ---------------------------------------------------------------------------

export type GrossMarginRow = {
  groupName: string;
  billsCount: number;
  qtySold: number;
  netRevenue: number;
  costOfGoods: number;
  grossMargin: number;
  marginPct: number;
  discountTotal: number;
};

export const GROSS_MARGIN_COLUMNS: ExportColumn[] = [
  { key: "groupName", header: "Group" },
  { key: "billsCount", header: "Bills" },
  { key: "qtySold", header: "Units sold" },
  { key: "netRevenue", header: "Net revenue (INR)" },
  { key: "costOfGoods", header: "COGS (INR)" },
  { key: "grossMargin", header: "Gross margin (INR)" },
  { key: "marginPct", header: "Margin %" },
  { key: "discountTotal", header: "Discounts (INR)" },
];

// ---------------------------------------------------------------------------
// Shrinkage & Anomaly Radar
// ---------------------------------------------------------------------------

export type StaffAnomalyRow = {
  actorId: string;
  actorName: string;
  completedBills: number;
  voidedBills: number;
  voidRatePct: number;
  grossSales: number;
  discountTotal: number;
  discountRatePct: number;
  flagged: boolean;
};

export type ShiftVarianceAnomalyRow = {
  shiftId: string;
  shiftNo: string;
  locationLabel: string;
  closedAt: string;
  expectedCash: number;
  countedCash: number;
  variance: number;
};

export type NegativeAdjustmentAnomalyRow = {
  id: string;
  adjustmentNo: string;
  locationLabel: string;
  approvedAt: string;
  reason: string;
  unitsRemoved: number;
  hasProof: boolean;
};

// ---------------------------------------------------------------------------
// Peak-Hour & Day-of-Week Sales Heatmap
// ---------------------------------------------------------------------------

export type PeakHourCell = {
  dayIndex: number; // 0=Mon .. 6=Sun
  hour: number; // 0..23
  bills: number;
  revenue: number;
};
