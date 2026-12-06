import { describe, expect, it } from "vitest";
import { sortBatchesFefo } from "@/modules/inventory/fefo";

describe("sortBatchesFefo", () => {
  it("orders the earliest expiry first and null expiry last", () => {
    const batches = [
      { id: "b", expiryDate: null },
      { id: "c", expiryDate: "2027-06-30" },
      { id: "a", expiryDate: "2026-08-31" },
    ];

    expect(sortBatchesFefo(batches).map((batch) => batch.id)).toEqual([
      "a",
      "c",
      "b",
    ]);
  });

  it("breaks expiry ties by received date then id without mutating input", () => {
    const batches = [
      { id: "b", expiryDate: "2027-01-31", receivedAt: "2026-02-01" },
      { id: "a", expiryDate: "2027-01-31", receivedAt: "2026-01-01" },
      { id: "c", expiryDate: "2027-01-31", receivedAt: "2026-01-01" },
    ];

    const sorted = sortBatchesFefo(batches);
    expect(sorted.map((batch) => batch.id)).toEqual(["a", "c", "b"]);
    expect(batches.map((batch) => batch.id)).toEqual(["b", "a", "c"]);
  });
});
