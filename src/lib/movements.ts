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
