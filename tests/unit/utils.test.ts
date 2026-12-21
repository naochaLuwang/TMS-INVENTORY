import { describe, expect, it } from "vitest";
import { cn } from "@/lib/utils";
import { findByBarcode } from "@/lib/barcode";

describe("cn", () => {
  it("merges conflicting tailwind classes", () => {
    expect(cn("px-2", "px-4")).toBe("px-4");
  });

  it("keeps non-conflicting classes", () => {
    expect(cn("rounded-md", "border")).toBe("rounded-md border");
  });
});

describe("findByBarcode", () => {
  const items = [
    { id: "first", barcodes: ["890000000001", "SKU-1"] },
    { id: "second", barcodes: ["890000000002"] },
  ];

  it("matches a trimmed barcode case-insensitively", () => {
    expect(findByBarcode(items, " sku-1 ")?.id).toBe("first");
  });

  it("returns undefined for blank or unknown barcodes", () => {
    expect(findByBarcode(items, "  ")).toBeUndefined();
    expect(findByBarcode(items, "890000000009")).toBeUndefined();
  });
});
