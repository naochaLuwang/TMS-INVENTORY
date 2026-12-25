import { timingSafeEqual } from "crypto";
import { z } from "zod";

const lineSchema = z
  .object({
    externalVariantId: z.string().trim().min(1).max(200).optional(),
    barcode: z.string().trim().min(1).max(200).optional(),
    qty: z.number().int().positive().max(1000),
  })
  .superRefine((line, ctx) => {
    if (!line.externalVariantId && !line.barcode) {
      ctx.addIssue({
        code: "custom",
        message: "Each line needs a variant id or barcode.",
      });
    }
  });

export const reserveOnlineHoldSchema = z.object({
  externalOrderId: z.string().trim().min(1).max(200),
  locationId: z.string().uuid().optional(),
  ttlMinutes: z.number().int().min(1).max(240).optional(),
  lines: z.array(lineSchema).min(1).max(100),
  idempotencyKey: z.string().trim().min(1).max(200).optional(),
});

export const commitOnlineHoldSchema = z.object({
  externalOrderId: z.string().trim().min(1).max(200),
  paymentReference: z.string().trim().min(1).max(200).optional(),
  idempotencyKey: z.string().trim().min(1).max(200).optional(),
});

export const releaseOnlineHoldSchema = z.object({
  externalOrderId: z.string().trim().min(1).max(200),
  idempotencyKey: z.string().trim().min(1).max(200).optional(),
});

export const consumeOnlineHoldSchema = z.object({
  externalOrderId: z.string().trim().min(1).max(200),
  reason: z.string().trim().min(1).max(300).optional(),
  idempotencyKey: z.string().trim().min(1).max(200).optional(),
});

export const bindOnlineHoldSchema = z.object({
  externalOrderId: z.string().trim().min(1).max(200),
  websiteOrderId: z.string().trim().min(1).max(200),
  idempotencyKey: z.string().trim().min(1).max(200).optional(),
});

export const returnOnlineHoldSchema = z.object({
  externalOrderId: z.string().trim().min(1).max(200),
  lines: z.array(lineSchema).min(1).max(100),
  idempotencyKey: z.string().trim().min(1).max(200),
});

export type ReserveOnlineHoldInput = z.infer<typeof reserveOnlineHoldSchema>;
export type CommitOnlineHoldInput = z.infer<typeof commitOnlineHoldSchema>;
export type ReleaseOnlineHoldInput = z.infer<typeof releaseOnlineHoldSchema>;
export type ConsumeOnlineHoldInput = z.infer<typeof consumeOnlineHoldSchema>;
export type BindOnlineHoldInput = z.infer<typeof bindOnlineHoldSchema>;
export type ReturnOnlineHoldInput = z.infer<typeof returnOnlineHoldSchema>;

export type OnlineHoldStatus =
  "held" | "committed" | "consumed" | "released" | "expired" | "not_found";

export type OnlineHoldResult = {
  hold_id?: string;
  external_order_id: string;
  website_order_id?: string | null;
  location_id?: string;
  status: OnlineHoldStatus;
  expires_at?: string | null;
};

export type OnlineReturnResult = OnlineHoldResult & {
  returned_qty: number;
  unapplied_qty: number;
};

export function verifyIntegrationSecret(
  provided: string | null | undefined,
  expected: string | undefined,
): boolean {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
