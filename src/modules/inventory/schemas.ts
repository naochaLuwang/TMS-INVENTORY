import { z } from "zod";
import {
  optionalMoney,
  optionalText,
  quantity,
  uuid,
} from "@/lib/validation/common";

const batchId = z.preprocess(
  (value) => (value === "" || value === null ? undefined : value),
  z.string().uuid("Choose a valid batch.").optional(),
);

export const openingSchema = z.object({
  locationId: uuid,
  variantId: uuid,
  batchId,
  qty: quantity,
  unitCost: optionalMoney,
  referenceNo: optionalText(80),
});

export const receiptSchema = openingSchema;

export const adjustmentSchema = z.object({
  locationId: uuid,
  variantId: uuid,
  batchId,
  qtyDelta: z.coerce
    .number()
    .int("Whole units only.")
    .refine((value) => value !== 0, "Change cannot be zero."),
  reason: z.string().trim().min(3, "Give a reason.").max(300),
  referenceNo: optionalText(80),
});

export const transferSchema = z
  .object({
    sourceLocationId: uuid,
    destinationLocationId: uuid,
    variantId: uuid,
    batchId,
    qty: quantity,
    referenceNo: optionalText(80),
    reason: optionalText(300),
  })
  .refine((value) => value.sourceLocationId !== value.destinationLocationId, {
    path: ["destinationLocationId"],
    message: "Choose a different destination.",
  });

export type OpeningInput = z.infer<typeof openingSchema>;
export type ReceiptInput = z.infer<typeof receiptSchema>;
export type AdjustmentInput = z.infer<typeof adjustmentSchema>;
export type TransferInput = z.infer<typeof transferSchema>;
