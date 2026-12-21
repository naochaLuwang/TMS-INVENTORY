import { describe, expect, it } from "vitest";
import { canAccessModule } from "@/lib/auth/modules";
import type { Capability } from "@/lib/auth/viewer";

const posOnly: Capability[] = ["pos.read", "pos.sell", "pos.shift"];

describe("module access", () => {
  it("shows POS modules to sales staff and nothing else", () => {
    expect(canAccessModule(posOnly, "/pos")).toBe(true);
    expect(canAccessModule(posOnly, "/pos/sales")).toBe(true);
    expect(canAccessModule(posOnly, "/pos/shift")).toBe(true);
    expect(canAccessModule(posOnly, "/stock")).toBe(false);
    expect(canAccessModule(posOnly, "/catalogue")).toBe(false);
    expect(canAccessModule(posOnly, "/admin")).toBe(false);
  });

  it("keeps the terminal hidden from read-only POS staff", () => {
    expect(canAccessModule(["pos.read"], "/pos")).toBe(false);
    expect(canAccessModule(["pos.read"], "/pos/sales")).toBe(true);
    expect(canAccessModule(["pos.read"], "/pos/shift")).toBe(true);
    expect(canAccessModule(["pos.read"], "/pos/settings")).toBe(false);
  });

  it("requires the module-specific permission for create links", () => {
    expect(canAccessModule(["catalog.read"], "/catalogue/new")).toBe(false);
    expect(
      canAccessModule(["catalog.read", "catalog.write"], "/catalogue/new"),
    ).toBe(true);
    expect(canAccessModule(["locations.read"], "/locations/new")).toBe(false);
  });
});
