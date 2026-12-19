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

export function movementTypeLabel(movementType: string) {
  return labels[movementType] ?? movementType.replaceAll("_", " ");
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
};

/**
 * Collapses the ledger rows that belong to one transfer document into a single
 * entry. A transfer writes two in/out rows on dispatch and two on receipt, so the
 * raw ledger shows the same physical move up to four times.
 */
export function groupMovements<T extends GroupableMovement>(
  rows: T[],
): MovementGroup<T>[] {
  const transfers = new Map<string, MovementGroup<T>>();
  const groups: MovementGroup<T>[] = [];

  for (const row of rows) {
    if (!row.movementType.startsWith("transfer_") || !row.movementGroupId) {
      groups.push({ key: row.id, rows: [row], isTransfer: false });
      continue;
    }

    const existing = transfers.get(row.movementGroupId);
    if (existing) {
      existing.rows.push(row);
      continue;
    }

    const group: MovementGroup<T> = {
      key: row.movementGroupId,
      rows: [row],
      isTransfer: true,
    };
    transfers.set(row.movementGroupId, group);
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
  const sent = rows
    .filter((row) => row.movementType === "transfer_dispatch")
    .reduce(
      (total, row) => (row.signedQty > 0 ? total + row.signedQty : total),
      0,
    );
  const received = rows
    .filter((row) => row.movementType === "transfer_receipt")
    .reduce(
      (total, row) => (row.signedQty > 0 ? total + row.signedQty : total),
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
