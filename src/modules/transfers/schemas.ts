import { z } from "zod";
import { optionalText, quantity, uuid } from "@/lib/validation/common";

const batchId = z.preprocess(
  (value) => (value === "" || value === null ? undefined : value),
  z.string().uuid("Choose a valid batch.").optional(),
);

export const transferLineSchema = z.object({
  variantId: uuid,
  batchId,
  qty: quantity,
});

export const createTransferSchema = z
  .object({
    sourceLocationId: uuid,
    destinationLocationId: uuid,
    referenceNo: optionalText(80),
    reason: optionalText(300),
    lines: z.array(transferLineSchema).min(1, "Add at least one line."),
  })
  .refine((value) => value.sourceLocationId !== value.destinationLocationId, {
    path: ["destinationLocationId"],
    message: "Choose a different destination.",
  });

export const requestTransferLineSchema = z.object({
  variantId: uuid,
  qty: quantity,
});

export const requestTransferSchema = z
  .object({
    sourceLocationId: uuid,
    destinationLocationId: uuid,
    reason: z.string().trim().min(3, "Give a reason.").max(300),
    lines: z.array(requestTransferLineSchema).min(1, "Add at least one line."),
  })
  .refine((value) => value.sourceLocationId !== value.destinationLocationId, {
    path: ["destinationLocationId"],
    message: "Choose a different destination.",
  });

export const TRANSFER_REQUEST_CANDIDATE_PAGE_SIZE = 25;

export const candidateQuerySchema = z.object({
  destinationLocationId: uuid,
  query: z.string().trim().max(80).optional(),
  outOfStockOnly: z.boolean().optional(),
  page: z.coerce.number().int().min(1).max(100000).optional(),
});

export const receiveLineSchema = z.object({
  itemId: uuid,
  receivedQty: z.coerce.number().int("Whole units only.").min(0),
  damagedQty: z.coerce.number().int("Whole units only.").min(0),
});

export const receiveTransferSchema = z.object({
  transferId: uuid,
  notes: optionalText(300),
  lines: z.array(receiveLineSchema).min(1, "Enter a received quantity."),
});

export const closeTransferSchema = z.object({
  transferId: uuid,
  reason: z.string().trim().min(3, "Give a reason.").max(300),
});

export const transitionTransferSchema = z
  .object({
    id: uuid,
    action: z.enum(["submit", "approve", "reject", "pack"]),
    reason: optionalText(300),
  })
  .refine(
    (value) => value.action !== "reject" || (value.reason ?? "").length >= 3,
    { path: ["reason"], message: "Give a rejection reason." },
  );

export const resolveDiscrepancySchema = z.object({
  discrepancyId: uuid,
  transferId: uuid,
  reason: z.string().trim().min(3, "Give a reason.").max(300),
});

export type CreateTransferInput = z.infer<typeof createTransferSchema>;
export type RequestTransferInput = z.infer<typeof requestTransferSchema>;
export type CandidateQueryInput = z.infer<typeof candidateQuerySchema>;
export type ReceiveTransferInput = z.infer<typeof receiveTransferSchema>;
export type CloseTransferInput = z.infer<typeof closeTransferSchema>;
export type TransitionTransferInput = z.infer<typeof transitionTransferSchema>;
export type ResolveDiscrepancyInput = z.infer<typeof resolveDiscrepancySchema>;
