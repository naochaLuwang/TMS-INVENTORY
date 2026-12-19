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
    movementType: movementTypeLabel(movement.movementType),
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
