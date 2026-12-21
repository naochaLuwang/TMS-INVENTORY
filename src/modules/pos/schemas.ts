import { z } from "zod";
import { optionalText, uuid } from "@/lib/validation/common";

const POS_MONEY_MAX = 100_000_000;

const posMoney = z.coerce
  .number()
  .finite("Enter a valid amount.")
  .min(0, "Cannot be negative.")
  .max(POS_MONEY_MAX, "Amount is too large.")
  .refine(
    (value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-6,
    "At most two decimal places.",
  );

const posPrice = posMoney.max(10_000_000, "Price is too large.");
const lineDiscount = posMoney;

export const openShiftSchema = z.object({
  openingFloat: posMoney,
});

export const stationPasscodeSchema = z
  .string()
  .trim()
  .regex(/^[0-9]{4}$/, "Passcode must be 4 digits.");

export const unlockStationSchema = z.object({
  stationId: uuid,
  passcode: stationPasscodeSchema,
  redirectTo: z.string().max(100).optional(),
});

export const createStationSchema = z.object({
  locationId: uuid,
  name: z
    .string()
    .trim()
    .min(1, "Station name is required.")
    .max(80, "Station name is too long."),
  passcode: stationPasscodeSchema,
});

export const updateStationSchema = z.object({
  stationId: uuid,
  locationId: uuid,
  name: z
    .string()
    .trim()
    .min(1, "Station name is required.")
    .max(80, "Station name is too long."),
  isActive: z.preprocess(
    (value) => value === true || value === "true" || value === "on",
    z.boolean(),
  ),
  passcode: z.preprocess((value) => {
    const text = typeof value === "string" ? value.trim() : "";
    return text === "" ? undefined : text;
  }, stationPasscodeSchema.optional()),
});

export const cashMovementSchema = z.object({
  shiftId: uuid,
  kind: z.enum(["pay_in", "pay_out"], { message: "Choose cash in or out." }),
  amount: posMoney.refine((value) => value > 0, "Amount must be positive."),
  reason: z.string().trim().min(3, "Give a reason.").max(200),
});

export const closeShiftSchema = z.object({
  shiftId: uuid,
  countedCash: posMoney,
  notes: optionalText(300),
});

export const saleLineSchema = z.object({
  variantId: uuid,
  batchId: z.preprocess(
    (value) => (value === "" || value === null ? undefined : value),
    uuid.optional(),
  ),
  qty: z.number().int("Whole units only.").positive().max(1_000_000),
  unitPrice: posPrice.optional(),
  discount: lineDiscount.optional(),
});

export const tenderSchema = z.object({
  method: z.enum(["cash", "upi", "card"], { message: "Choose a tender." }),
  amount: posMoney.refine((value) => value > 0, "Amount must be positive."),
  reference: optionalText(80),
});

export const customerSearchSchema = z.object({
  locationId: uuid,
  query: optionalText(100),
});

export const completeSaleSchema = z
  .object({
    locationId: uuid,
    lines: z.array(saleLineSchema).min(1, "Add at least one product."),
    tenders: z.array(tenderSchema),
    customerId: z.preprocess(
      (value) => (value === "" || value === null ? undefined : value),
      uuid.optional(),
    ),
    customerName: optionalText(100),
    customerPhone: optionalText(20),
    customerGstin: optionalText(20),
    salesAssociateId: z.preprocess(
      (value) => (value === "" || value === null ? undefined : value),
      uuid.optional(),
    ),
    billDiscountType: z.enum(["none", "amount", "percent"]).default("none"),
    billDiscountValue: z.preprocess(
      (value) => (value === "" || value == null ? 0 : value),
      posMoney,
    ),
    extraChargeAmount: z.preprocess(
      (value) => (value === "" || value == null ? 0 : value),
      posMoney,
    ),
    extraChargeLabel: optionalText(80),
    notes: optionalText(300),
  })
  .refine(
    (data) =>
      data.billDiscountType !== "percent" || data.billDiscountValue <= 100,
    {
      path: ["billDiscountValue"],
      message: "Discount percentage cannot exceed 100%.",
    },
  );

export const createSalesAssociateSchema = z.object({
  locationId: uuid,
  name: z
    .string()
    .trim()
    .min(1, "Associate name is required.")
    .max(80, "Associate name is too long."),
});

export const updateSalesAssociateSchema = z.object({
  associateId: uuid,
  locationId: uuid,
  name: z
    .string()
    .trim()
    .min(1, "Associate name is required.")
    .max(80, "Associate name is too long."),
  isActive: z.preprocess(
    (value) => value === true || value === "true" || value === "on",
    z.boolean(),
  ),
});

export const voidSaleSchema = z.object({
  saleId: uuid,
  reason: z.string().trim().min(3, "Give a reason.").max(200),
});

export const returnLineSchema = z.object({
  saleLineId: uuid,
  qty: z.number().int("Whole units only.").positive().max(1_000_000),
});

export const returnSaleSchema = z.object({
  saleId: uuid,
  lines: z
    .array(returnLineSchema)
    .min(1, "Choose at least one line to return."),
  tenders: z.array(tenderSchema).min(1, "Add a refund tender."),
  reason: z.string().trim().min(3, "Give a reason.").max(200),
});

export const posSettingsSchema = z.object({
  locationId: uuid,
  receiptHeader: optionalText(120),
  gstin: optionalText(20),
  phone: optionalText(20),
  footerNote: optionalText(200),
});

export type OpenShiftInput = z.infer<typeof openShiftSchema>;
export type UnlockStationInput = z.infer<typeof unlockStationSchema>;
export type CreateStationInput = z.infer<typeof createStationSchema>;
export type UpdateStationInput = z.infer<typeof updateStationSchema>;
export type CreateSalesAssociateInput = z.infer<
  typeof createSalesAssociateSchema
>;
export type UpdateSalesAssociateInput = z.infer<
  typeof updateSalesAssociateSchema
>;
export type CashMovementInput = z.infer<typeof cashMovementSchema>;
export type CloseShiftInput = z.infer<typeof closeShiftSchema>;
export type CustomerSearchInput = z.infer<typeof customerSearchSchema>;
export type CompleteSaleInput = z.infer<typeof completeSaleSchema>;
export type VoidSaleInput = z.infer<typeof voidSaleSchema>;
export type ReturnSaleInput = z.infer<typeof returnSaleSchema>;
export type PosSettingsInput = z.infer<typeof posSettingsSchema>;
