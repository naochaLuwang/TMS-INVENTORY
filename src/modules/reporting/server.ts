import "server-only";

import { listBalances, listMovementsPage } from "@/modules/inventory/server";
import type { MovementRow } from "@/modules/inventory/server";
import {
  aggregateStockValuation,
  summariseStockValuation,
  type StockValuationReport,
} from "./report-rows";

/** Rows a single export may carry; beyond this the report must be narrowed. */
export const MOVEMENT_REPORT_LIMIT = 5000;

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
