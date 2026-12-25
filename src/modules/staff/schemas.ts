import { z } from "zod";
import { checkbox, uuid } from "@/lib/validation/common";

const accountType = z.enum(["owner", "admin", "user"]);

const locationIds = z
  .array(uuid)
  .max(1, "One location per account.")
  .default([]);

const username = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, "Use at least 3 characters.")
  .max(32, "Use at most 32 characters.")
  .regex(
    /^[a-z0-9._-]+$/,
    "Use lowercase letters, numbers, dots, dashes or underscores.",
  );

const newPassword = z
  .string()
  .min(12, "Use at least 12 characters.")
  .max(72, "Use at most 72 characters.");

const resetPassword = z.preprocess(
  (value) =>
    typeof value === "string" && value.trim() === "" ? undefined : value,
  newPassword.optional(),
);

const staffBase = z.object({
  fullName: z.string().trim().min(2, "Enter the full name.").max(120),
  accountType,
  role: z.string().trim().max(40).optional(),
  locationIds,
  posKiosk: checkbox,
});

function checkRoleAndLocation(
  value: {
    accountType: "owner" | "admin" | "user";
    role?: string;
    locationIds: string[];
  },
  context: z.RefinementCtx,
) {
  if (value.accountType === "user" && !value.role) {
    context.addIssue({
      code: "custom",
      path: ["role"],
      message: "Choose a role for this user.",
    });
  }
  if (value.accountType === "user" && value.locationIds.length !== 1) {
    context.addIssue({
      code: "custom",
      path: ["locationIds"],
      message: "Assign exactly one location.",
    });
  }
}

export const createStaffSchema = staffBase
  .extend({
    username,
    password: newPassword,
  })
  .superRefine(checkRoleAndLocation);

export const updateStaffSchema = staffBase
  .extend({
    userId: uuid,
    isActive: checkbox,
    password: resetPassword,
  })
  .superRefine(checkRoleAndLocation);

export const deleteStaffSchema = z.object({
  userId: uuid,
});

export type CreateStaffInput = z.infer<typeof createStaffSchema>;
export type UpdateStaffInput = z.infer<typeof updateStaffSchema>;
export type DeleteStaffInput = z.infer<typeof deleteStaffSchema>;
