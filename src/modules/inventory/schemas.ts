import { z } from "zod";
import {
  checkbox,
  optionalMoney,
  optionalText,
  quantity,
  uuid,
} from "@/lib/validation/common";

const batchId = z.preprocess(
  (value) => (value === "" || value === null ? undefined : value),
  z.string().uuid("Choose a valid batch.").optional(),
);

const binId = z.preprocess(
  (value) =>
    value === "" || value === null || value === undefined ? undefined : value,
  z.string().uuid("Choose a valid bin.").optional(),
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

export const adjustmentLineSchema = z.object({
  variantId: uuid,
  batchId,
  qtyDelta: z.coerce
    .number()
    .int("Whole units only.")
    .refine((value) => value !== 0, "Change cannot be zero."),
});

export const multiAdjustmentSchema = z.object({
  locationId: uuid,
  reason: z.string().trim().min(3, "Give a reason.").max(300),
  referenceNo: optionalText(80),
  proofImagePath: optionalText(200),
  lines: z.array(adjustmentLineSchema).min(1, "Add at least one item."),
});

export const adjustmentTransitionSchema = z
  .object({
    id: uuid,
    action: z.enum(["approve", "reject"]),
    reason: optionalText(300),
  })
  .refine(
    (value) => value.action !== "reject" || (value.reason?.length ?? 0) >= 3,
    { path: ["reason"], message: "Give a rejection reason." },
  );

export const conversionSchema = z.object({
  locationId: uuid,
  variantId: uuid,
  batchId,
  toClassification: z.enum(["tester", "gwp", "sample"]),
  qty: quantity,
  reason: z.string().trim().min(3, "Give a reason.").max(300),
});

export const conversionLineSchema = z.object({
  variantId: uuid,
  batchId,
  toClassification: z.enum(["tester", "gwp", "sample"]),
  qty: quantity,
});

export const multiConversionSchema = z.object({
  locationId: uuid,
  reason: z.string().trim().min(3, "Give a reason.").max(300),
  lines: z.array(conversionLineSchema).min(1, "Add at least one item."),
});

export const conversionTransitionSchema = z
  .object({
    id: uuid,
    action: z.enum(["approve", "reject"]),
    reason: optionalText(300),
  })
  .refine(
    (value) => value.action !== "reject" || (value.reason?.length ?? 0) >= 3,
    { path: ["reason"], message: "Give a rejection reason." },
  );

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

export const countStartSchema = z.object({
  locationId: uuid,
  notes: optionalText(300),
  assignedTo: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    uuid.optional(),
  ),
  sectionLabel: optionalText(80),
  brandFilter: optionalText(100),
  isBlind: z
    .preprocess((v) => v === true || v === "true" || v === "on", z.boolean())
    .default(false),
});

export const countSaveSchema = z.object({
  id: uuid,
  items: z
    .array(
      z.object({
        id: uuid,
        countedQty: z.coerce
          .number()
          .int("Whole units only.")
          .min(0, "Must be zero or more."),
      }),
    )
    .min(1, "Nothing to save."),
});

export const countApproveSchema = z.object({
  id: uuid,
  acknowledge: checkbox,
  reason: optionalText(300),
});

export const countCancelSchema = z.object({
  id: uuid,
  reason: z.string().trim().min(3, "Give a reason.").max(300),
});

export const quarantineSchema = z.object({
  locationId: uuid,
  variantId: uuid,
  batchId,
  qty: quantity,
  reason: z.string().trim().min(3, "Give a reason.").max(300),
});

export const quarantineResolveSchema = z.object({
  locationId: uuid,
  variantId: uuid,
  batchId,
  binId,
  qty: quantity,
  action: z.enum(["release", "dispose"]),
  reason: z.string().trim().min(3, "Give a reason.").max(300),
});

export type OpeningInput = z.infer<typeof openingSchema>;
export type ReceiptInput = z.infer<typeof receiptSchema>;
export type AdjustmentInput = z.infer<typeof adjustmentSchema>;
export type MultiAdjustmentInput = z.infer<typeof multiAdjustmentSchema>;
export type AdjustmentTransitionInput = z.infer<
  typeof adjustmentTransitionSchema
>;
export type ConversionInput = z.infer<typeof conversionSchema>;
export type MultiConversionInput = z.infer<typeof multiConversionSchema>;
export type ConversionTransitionInput = z.infer<
  typeof conversionTransitionSchema
>;
export type TransferInput = z.infer<typeof transferSchema>;
export type CountStartInput = z.infer<typeof countStartSchema>;
export type CountSaveInput = z.infer<typeof countSaveSchema>;
export type CountApproveInput = z.infer<typeof countApproveSchema>;
export type CountCancelInput = z.infer<typeof countCancelSchema>;
export type QuarantineInput = z.infer<typeof quarantineSchema>;
export type QuarantineResolveInput = z.infer<typeof quarantineResolveSchema>;
