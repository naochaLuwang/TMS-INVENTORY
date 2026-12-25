import { describe, expect, it } from "vitest";
import {
  groupMovements,
  movementDocumentHref,
  movementTypeLabel,
  summariseConversion,
  summariseTransfer,
  type GroupableMovement,
} from "@/lib/movements";

function movement(
  overrides: Partial<GroupableMovement> &
    Pick<GroupableMovement, "id" | "movementType" | "signedQty">,
): GroupableMovement {
  return {
    movementGroupId: "group-1",
    locationName: "",
    sourceLocationName: "Main Warehouse",
    destinationLocationName: "Wangkhei",
    createdAt: "2026-12-10T10:00:00Z",
    batchNo: null,
    referenceNo: null,
    reason: null,
    ...overrides,
  };
}

describe("groupMovements", () => {
  it("collapses the dispatch and receipt rows of one transfer", () => {
    const rows = [
      movement({
        id: "receipt-in",
        movementType: "transfer_receipt",
        signedQty: 3,
      }),
      movement({
        id: "receipt-transit-out",
        movementType: "transfer_receipt",
        signedQty: -3,
      }),
      movement({
        id: "dispatch-transit-in",
        movementType: "transfer_dispatch",
        signedQty: 3,
      }),
      movement({
        id: "dispatch-source-out",
        movementType: "transfer_dispatch",
        signedQty: -3,
      }),
      movement({
        id: "opening",
        movementType: "opening_balance",
        movementGroupId: "group-2",
        signedQty: 10,
      }),
    ];

    const groups = groupMovements(rows);

    expect(groups).toHaveLength(2);
    expect(groups[0].isTransfer).toBe(true);
    expect(groups[0].rows).toHaveLength(4);
    expect(groups[1].isTransfer).toBe(false);
    expect(groups[1].rows[0].id).toBe("opening");
  });

  it("merges dispatch and receipt legs that share a transfer reference", () => {
    const groups = groupMovements([
      movement({
        id: "receipt-in",
        movementType: "transfer_receipt",
        signedQty: 3,
        movementGroupId: "receipt-group",
        referenceNo: "TRF-1",
      }),
      movement({
        id: "dispatch-out",
        movementType: "transfer_dispatch",
        signedQty: -3,
        movementGroupId: "dispatch-group",
        referenceNo: "TRF-1",
      }),
    ]);

    expect(groups).toHaveLength(1);
    expect(groups[0].key).toBe("TRF-1");
    expect(groups[0].rows.map((row) => row.id)).toEqual([
      "receipt-in",
      "dispatch-out",
    ]);
  });

  it("collapses conversion out/in rows into a single entry with target classification", () => {
    const groups = groupMovements([
      movement({
        id: "conv-out",
        movementType: "conversion",
        signedQty: -1,
        classification: "sellable",
        locationName: "MAKEUP STORE WANGKHEI",
        movementGroupId: "conv-group-1",
        referenceNo: "CNV-000001",
        reason: "Counter tester",
      }),
      movement({
        id: "conv-in",
        movementType: "conversion",
        signedQty: 1,
        classification: "tester",
        locationName: "MAKEUP STORE WANGKHEI",
        movementGroupId: "conv-group-1",
        referenceNo: "CNV-000001",
        reason: "Counter tester",
      }),
    ]);

    expect(groups).toHaveLength(1);
    expect(groups[0].isConversion).toBe(true);
    const summary = summariseConversion(groups[0].rows);
    expect(summary.qty).toBe(1);
    expect(summary.fromClassification).toBe("Sellable");
    expect(summary.toClassification).toBe("Tester");
    expect(summary.locationName).toBe("MAKEUP STORE WANGKHEI");
    expect(summary.referenceNo).toBe("CNV-000001");
    expect(summary.reason).toBe("Counter tester");
  });
});

describe("summariseTransfer", () => {
  it("reports a completed transfer once", () => {
    const summary = summariseTransfer([
      movement({
        id: "receipt-in",
        movementType: "transfer_receipt",
        signedQty: 3,
        batchNo: "B1",
      }),
      movement({
        id: "receipt-transit-out",
        movementType: "transfer_receipt",
        signedQty: -3,
        batchNo: "B1",
      }),
      movement({
        id: "dispatch-transit-in",
        movementType: "transfer_dispatch",
        signedQty: 3,
        batchNo: "B1",
      }),
      movement({
        id: "dispatch-source-out",
        movementType: "transfer_dispatch",
        signedQty: -3,
        batchNo: "B1",
      }),
    ]);

    expect(summary).toMatchObject({
      sent: 3,
      received: 3,
      status: "Received",
      source: "Main Warehouse",
      destination: "Wangkhei",
    });
  });

  it("counts the external leg rows when in-transit rows are hidden", () => {
    const summary = summariseTransfer([
      movement({
        id: "receipt-in",
        movementType: "transfer_receipt",
        signedQty: 3,
      }),
      movement({
        id: "dispatch-out",
        movementType: "transfer_dispatch",
        signedQty: -3,
      }),
    ]);

    expect(summary).toMatchObject({ sent: 3, received: 3, status: "Received" });
  });

  it("reports a partial receipt", () => {
    const summary = summariseTransfer([
      movement({
        id: "receipt-in",
        movementType: "transfer_receipt",
        signedQty: 2,
      }),
      movement({
        id: "dispatch-transit-in",
        movementType: "transfer_dispatch",
        signedQty: 5,
      }),
    ]);

    expect(summary.sent).toBe(5);
    expect(summary.received).toBe(2);
    expect(summary.status).toBe("Partially received");
  });

  it("reports stock still in transit", () => {
    const summary = summariseTransfer([
      movement({
        id: "dispatch",
        movementType: "transfer_dispatch",
        signedQty: 4,
      }),
    ]);

    expect(summary.status).toBe("In transit");
  });

  it("reports a returned transfer", () => {
    const summary = summariseTransfer([
      movement({
        id: "reject",
        movementType: "transfer_reject",
        signedQty: 4,
      }),
    ]);

    expect(summary.received).toBe(0);
    expect(summary.status).toBe("Returned");
  });
});

describe("movementTypeLabel", () => {
  it("distinguishes online orders and returns from POS sales", () => {
    expect(movementTypeLabel("sale")).toBe("Sale");
    expect(movementTypeLabel("sale", "pos_sale")).toBe("Sale");
    expect(movementTypeLabel("sale", "online_hold")).toBe("Online order");
    expect(movementTypeLabel("sales_return")).toBe("Sales return");
    expect(movementTypeLabel("sales_return", "online_hold_return")).toBe(
      "Online return",
    );
  });
});

describe("movementDocumentHref", () => {
  it("resolves POS, online order, GRN, transfer, adjustment, and conversion links", () => {
    expect(
      movementDocumentHref({ referenceType: "sale", referenceId: "s1" }),
    ).toBe("/pos/sales/s1");
    expect(
      movementDocumentHref({
        referenceType: "online_hold",
        referenceId: "h1",
        referenceNo: "ord-123",
      }),
    ).toBe("/online-orders/ord-123");
    expect(
      movementDocumentHref({
        referenceType: "goods_receipt",
        referenceId: "g1",
      }),
    ).toBe("/procurement/goods-receipts/g1");
    expect(
      movementDocumentHref({
        referenceType: "stock_transfer",
        referenceId: "t1",
      }),
    ).toBe("/transfers/t1");
    expect(
      movementDocumentHref({
        referenceType: "stock_adjustment",
        referenceId: "a1",
      }),
    ).toBe("/stock/adjustments/a1");
    expect(
      movementDocumentHref({
        referenceType: "stock_conversion",
        referenceId: "c1",
      }),
    ).toBe("/stock/conversions/c1");
    expect(
      movementDocumentHref({
        referenceType: "opening_balance",
        referenceId: null,
      }),
    ).toBeNull();
  });
});
