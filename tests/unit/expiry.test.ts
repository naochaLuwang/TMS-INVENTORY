import { describe, expect, it } from "vitest";
import { daysUntilExpiry, expiryBand, istToday } from "@/lib/expiry";

describe("expiry helpers", () => {
  it("computes the IST date regardless of UTC time", () => {
    // 2026-12-31 20:00 UTC is 2027-01-01 01:30 IST.
    expect(istToday(new Date("2026-12-31T20:00:00Z"))).toBe("2027-01-01");
  });

  it("counts whole days until expiry and negative days after", () => {
    expect(daysUntilExpiry("2027-01-10", "2027-01-01")).toBe(9);
    expect(daysUntilExpiry("2026-12-30", "2027-01-01")).toBe(-2);
    expect(daysUntilExpiry("2027-01-01", "2027-01-01")).toBe(0);
  });

  it("maps days left to expiry bands", () => {
    expect(expiryBand(-1)).toBe("expired");
    expect(expiryBand(0)).toBe("days30");
    expect(expiryBand(30)).toBe("days30");
    expect(expiryBand(31)).toBe("days90");
    expect(expiryBand(90)).toBe("days90");
    expect(expiryBand(91)).toBe("days180");
    expect(expiryBand(180)).toBe("days180");
    expect(expiryBand(181)).toBe("healthy");
  });
});
