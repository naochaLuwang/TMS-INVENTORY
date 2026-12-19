import { z } from "zod";
import { checkbox, uuid } from "@/lib/validation/common";

export const reorderRuleSchema = z
  .object({
    locationId: uuid,
    variantId: uuid,
    reorderPoint: z.coerce
      .number()
      .int("Whole units only.")
      .min(0, "Cannot be negative.")
      .max(1_000_000),
    targetQty: z.coerce
      .number()
      .int("Whole units only.")
      .positive("Must be greater than zero.")
      .max(1_000_000),
    isActive: checkbox,
  })
  .refine((value) => value.targetQty > value.reorderPoint, {
    path: ["targetQty"],
    message: "Target must exceed the reorder point.",
  });

export type ReorderRuleInput = z.infer<typeof reorderRuleSchema>;
