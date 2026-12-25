type MovementLike = {
  movementType: string;
  locationName: string;
  sourceLocationName: string;
  destinationLocationName: string;
};

const labels: Record<string, string> = {
  opening_balance: "Opening stock",
  purchase_receipt: "Purchase receipt",
  purchase_return: "Purchase return",
  sales_return: "Sales return",
  transfer_dispatch: "Transfer out",
  transfer_receipt: "Transfer in",
  transfer_reject: "Transfer returned",
  adjustment: "Adjustment",
  conversion: "Classification change",
  sale: "Sale",
  disposal: "Disposal",
  reversal: "Reversal",
};

export function movementTypeLabel(
  movementType: string,
  referenceType?: string | null,
) {
  if (movementType === "sale" && referenceType === "online_hold") {
    return "Online order";
  }
  if (
    movementType === "sales_return" &&
    referenceType === "online_hold_return"
  ) {
    return "Online return";
  }
  return labels[movementType] ?? movementType.replaceAll("_", " ");
}

/**
 * Resolves the in-app document/invoice route for a ledger movement when one
 * exists (POS sale, online order, GRN, transfer, adjustment, conversion).
 */
export function movementDocumentHref(movement: {
  referenceType?: string | null;
  referenceId?: string | null;
  referenceNo?: string | null;
}): string | null {
  const { referenceType, referenceId, referenceNo } = movement;
  if (!referenceType) return null;
  switch (referenceType) {
    case "sale":
    case "sale_void":
      return referenceId ? `/pos/sales/${referenceId}` : null;
    case "online_hold":
    case "online_hold_return":
    case "online_delivery":
    case "online_pickup":
      return referenceNo
        ? `/online-orders/${encodeURIComponent(referenceNo)}`
        : null;
    case "goods_receipt":
      return referenceId ? `/procurement/goods-receipts/${referenceId}` : null;
    case "stock_transfer":
      return referenceId ? `/transfers/${referenceId}` : null;
    case "stock_adjustment":
      return referenceId ? `/stock/adjustments/${referenceId}` : null;
    case "stock_conversion":
      return referenceId ? `/stock/conversions/${referenceId}` : null;
    default:
      return null;
  }
}

/** Every ledger movement type with its display label, for filters. */
export const movementTypeOptions = Object.entries(labels).map(
  ([value, label]) => ({ value, label }),
);

/**
 * Where the stock came from and where it went, in words. A transfer writes two
 * ledger rows for the same document: the dispatch row leaves the source for the
 * in-transit location, the receipt row leaves in-transit for the destination.
 */
export function movementRouteLabel(movement: MovementLike) {
  switch (movement.movementType) {
    case "transfer_dispatch":
      return movement.sourceLocationName
        ? `Out of ${movement.sourceLocationName} → in transit`
        : movement.locationName;
    case "transfer_receipt":
      return movement.destinationLocationName
        ? `In transit → ${movement.destinationLocationName}`
        : movement.locationName;
    case "transfer_reject":
      return movement.sourceLocationName
        ? `In transit → back to ${movement.sourceLocationName}`
        : movement.locationName;
    default:
      return movement.locationName;
  }
}

export function movementDirection(movementType: string, signedQty: number) {
  if (movementType === "transfer_dispatch") return "out" as const;
  if (movementType === "transfer_receipt") return "in" as const;
  return signedQty > 0 ? ("in" as const) : ("out" as const);
}

export type GroupableMovement = MovementLike & {
  id: string;
  movementGroupId: string | null;
  classification?: string;
  createdAt: string;
  signedQty: number;
  batchNo: string | null;
  referenceNo: string | null;
  reason: string | null;
};

export type MovementGroup<T> = {
  key: string;
  rows: T[];
  isTransfer: boolean;
  isConversion?: boolean;
};

/**
 * Collapses the ledger rows that belong to one transfer or conversion document
 * into a single entry.
 */
export function groupMovements<T extends GroupableMovement>(
  rows: T[],
): MovementGroup<T>[] {
  const transfers = new Map<string, MovementGroup<T>>();
  const conversions = new Map<string, MovementGroup<T>>();
  const groups: MovementGroup<T>[] = [];

  for (const row of rows) {
    if (
      row.movementType === "conversion" &&
      (row.movementGroupId || row.referenceNo)
    ) {
      const key = `${row.locationName}:${row.movementGroupId ?? row.referenceNo}`;
      const existing = conversions.get(key);
      if (existing) {
        existing.rows.push(row);
        continue;
      }
      const group: MovementGroup<T> = {
        key: `conv:${key}`,
        rows: [row],
        isTransfer: false,
        isConversion: true,
      };
      conversions.set(key, group);
      groups.push(group);
      continue;
    }

    if (!row.movementType.startsWith("transfer_") || !row.movementGroupId) {
      groups.push({ key: row.id, rows: [row], isTransfer: false });
      continue;
    }

    // Dispatch and receipt legs have different group ids in the ledger, so
    // group the whole transfer document by its reference number when present.
    const key = row.referenceNo ?? row.movementGroupId;
    const existing = transfers.get(key);
    if (existing) {
      existing.rows.push(row);
      continue;
    }

    const group: MovementGroup<T> = {
      key,
      rows: [row],
      isTransfer: true,
    };
    transfers.set(key, group);
    groups.push(group);
  }

  return groups;
}

export type TransferSummary = {
  sent: number;
  received: number;
  status: "In transit" | "Received" | "Partially received" | "Returned";
  source: string;
  destination: string;
  latestAt: string;
  batches: string[];
  referenceNo: string | null;
};

export function summariseTransfer(rows: GroupableMovement[]): TransferSummary {
  const dispatchRows = rows.filter(
    (row) => row.movementType === "transfer_dispatch",
  );
  const receiptRows = rows.filter(
    (row) => row.movementType === "transfer_receipt",
  );
  // Each leg has a source/destination row and an in-transit row. Prefer the
  // external side, but fall back if the internal side is the only one present.
  const sentRows = dispatchRows.some((row) => row.signedQty < 0)
    ? dispatchRows.filter((row) => row.signedQty < 0)
    : dispatchRows.filter((row) => row.signedQty > 0);
  const receivedRows = receiptRows.some((row) => row.signedQty > 0)
    ? receiptRows.filter((row) => row.signedQty > 0)
    : receiptRows.filter((row) => row.signedQty < 0);
  const sent = sentRows.reduce(
    (total, row) => total + Math.abs(row.signedQty),
    0,
  );
  const received = receivedRows.reduce(
    (total, row) => total + Math.abs(row.signedQty),
    0,
  );
  const returned = rows.some((row) => row.movementType === "transfer_reject");
  const latest = rows[0];

  let status: TransferSummary["status"];
  if (received > 0 && received >= sent) status = "Received";
  else if (received > 0) status = "Partially received";
  else if (returned) status = "Returned";
  else status = "In transit";

  return {
    sent,
    received,
    status,
    source: latest?.sourceLocationName ?? latest?.locationName ?? "",
    destination: latest?.destinationLocationName ?? "",
    latestAt: latest?.createdAt ?? "",
    batches: [
      ...new Set(rows.map((row) => row.batchNo).filter(Boolean) as string[]),
    ],
    referenceNo: latest?.referenceNo ?? null,
  };
}

const classificationLabels: Record<string, string> = {
  sellable: "Sellable",
  tester: "Tester",
  gwp: "Gift with purchase",
  sample: "Sample",
  damaged: "Damaged",
  expired: "Expired",
  quarantine: "Quarantine",
};

export function classificationLabel(classification?: string | null) {
  if (!classification) return "";
  return classificationLabels[classification] ?? classification;
}

export type ConversionSummary = {
  qty: number;
  fromClassification: string;
  toClassification: string;
  locationName: string;
  latestAt: string;
  batchNo: string | null;
  referenceNo: string | null;
  reason: string | null;
};

export function summariseConversion(
  rows: GroupableMovement[],
): ConversionSummary {
  const outRow = rows.find((r) => r.signedQty < 0);
  const inRow = rows.find((r) => r.signedQty > 0);
  const latest = inRow ?? outRow ?? rows[0];
  const qty = Math.abs(inRow?.signedQty ?? outRow?.signedQty ?? 0);

  return {
    qty,
    fromClassification: classificationLabel(
      outRow?.classification ?? "sellable",
    ),
    toClassification: classificationLabel(inRow?.classification ?? ""),
    locationName: latest?.locationName ?? "",
    latestAt: latest?.createdAt ?? "",
    batchNo: latest?.batchNo ?? null,
    referenceNo: latest?.referenceNo ?? null,
    reason: latest?.reason ?? null,
  };
}
