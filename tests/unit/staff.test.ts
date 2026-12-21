import { describe, expect, it } from "vitest";
import { createStaffSchema, updateStaffSchema } from "@/modules/staff/schemas";
import { staffEmailFor, displayUsername } from "@/lib/auth/username";
import { landingPathForRoles } from "@/lib/auth/landing";

const userId = "11111111-1111-4111-8111-111111111111";
const locationId = "22222222-2222-4222-8222-222222222222";

const base = {
  fullName: "Priya Sharma",
  username: "  PRIYA.Sharma ",
  password: "correct horse battery",
};

describe("createStaffSchema", () => {
  it("normalises username and allows an admin without locations", () => {
    const result = createStaffSchema.safeParse({
      ...base,
      accountType: "admin",
      locationIds: [],
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.username).toBe("priya.sharma");
    }
  });

  it("requires a role and location for a user", () => {
    const noRole = createStaffSchema.safeParse({
      ...base,
      accountType: "user",
      locationIds: [locationId],
    });
    expect(noRole.success).toBe(false);

    const noLocation = createStaffSchema.safeParse({
      ...base,
      accountType: "user",
      role: "branch_associate",
      locationIds: [],
    });
    expect(noLocation.success).toBe(false);
  });

  it("accepts a complete user", () => {
    const result = createStaffSchema.safeParse({
      ...base,
      accountType: "user",
      role: "branch_associate",
      locationIds: [locationId],
    });
    expect(result.success).toBe(true);
  });

  it("rejects two locations even for an admin", () => {
    const result = createStaffSchema.safeParse({
      ...base,
      accountType: "admin",
      locationIds: [locationId, "33333333-3333-4333-8333-333333333333"],
    });
    expect(result.success).toBe(false);
  });

  it("rejects short passwords and invalid usernames", () => {
    expect(
      createStaffSchema.safeParse({
        ...base,
        password: "short",
        accountType: "admin",
        locationIds: [],
      }).success,
    ).toBe(false);
    expect(
      createStaffSchema.safeParse({
        ...base,
        username: "not a username",
        accountType: "admin",
        locationIds: [],
      }).success,
    ).toBe(false);
  });

  it("maps usernames to the internal staff email domain", () => {
    expect(staffEmailFor(" Priya.Sharma ")).toBe(
      "priya.sharma@staff.tms.local",
    );
    expect(staffEmailFor("Owner@Example.com")).toBe("owner@example.com");
    expect(displayUsername("priya@staff.tms.local", undefined)).toBe("priya");
    expect(displayUsername("old@example.com", "New.Name")).toBe("new.name");
  });

  it("lands sales associates on the POS terminal", () => {
    expect(landingPathForRoles(["branch_associate"])).toBe("/pos");
    expect(landingPathForRoles(["branch_manager"])).toBe("/dashboard");
    expect(landingPathForRoles([])).toBe("/dashboard");
  });
});

describe("updateStaffSchema", () => {
  it("parses the active checkbox and requires a user role", () => {
    const active = updateStaffSchema.safeParse({
      userId,
      fullName: "Priya Sharma",
      accountType: "user",
      role: "branch_manager",
      locationIds: [locationId],
      isActive: "on",
    });
    expect(active.success).toBe(true);
    if (active.success) expect(active.data.isActive).toBe(true);

    const missingRole = updateStaffSchema.safeParse({
      userId,
      fullName: "Priya Sharma",
      accountType: "user",
      locationIds: [locationId],
      isActive: "on",
    });
    expect(missingRole.success).toBe(false);
  });

  it("keeps the password when the reset field is blank", () => {
    const result = updateStaffSchema.safeParse({
      userId,
      fullName: "Priya Sharma",
      accountType: "user",
      role: "branch_manager",
      locationIds: [locationId],
      isActive: "on",
      password: "",
    });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.password).toBeUndefined();

    const short = updateStaffSchema.safeParse({
      userId,
      fullName: "Priya Sharma",
      accountType: "user",
      role: "branch_manager",
      locationIds: [locationId],
      isActive: "on",
      password: "short",
    });
    expect(short.success).toBe(false);
  });
});
