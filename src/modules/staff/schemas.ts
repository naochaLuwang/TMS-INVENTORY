import { z } from "zod";
import { checkbox, uuid } from "@/lib/validation/common";

const accountType = z.enum(["admin", "user"]);

const locationIds = z
  .array(uuid)
  .max(1, "One location per account.")
  .default([]);

const staffBase = z.object({
  fullName: z.string().trim().min(2, "Enter the full name.").max(120),
  email: z.string().trim().toLowerCase().email("Enter a valid email.").max(160),
  accountType,
  role: z.string().trim().max(40).optional(),
  locationIds,
  password: z
    .string()
    .min(12, "Use at least 12 characters.")
    .max(72, "Use at most 72 characters."),
});

export const createStaffSchema = staffBase.superRefine((value, context) => {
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
});

export const updateStaffSchema = staffBase
  .omit({ email: true, password: true })
  .extend({
    userId: uuid,
    isActive: checkbox,
  })
  .superRefine((value, context) => {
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
  });

export type CreateStaffInput = z.infer<typeof createStaffSchema>;
export type UpdateStaffInput = z.infer<typeof updateStaffSchema>;
