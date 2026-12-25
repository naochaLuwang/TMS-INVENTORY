import { z } from "zod";
import { checkbox, optionalText, uuid } from "@/lib/validation/common";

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
  category: optionalText(40),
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
  method: z.enum(["cash", "upi", "card", "mwallet", "mcoins", "gift_card"], {
    message: "Choose a tender.",
  }),
  amount: posMoney.refine((value) => value > 0, "Amount must be positive."),
  reference: optionalText(80),
});

export const returnTenderSchema = z.object({
  method: z.enum(["cash", "upi", "card", "mwallet"], {
    message: "Choose a refund tender.",
  }),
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
    couponCode: optionalText(40),
    promoId: z.preprocess(
      (value) => (value === "" || value === null ? undefined : value),
      uuid.optional(),
    ),
    promoName: optionalText(100),
    walletTokenId: z.preprocess(
      (value) => (value === "" || value === null ? undefined : value),
      uuid.optional(),
    ),
    mcoinsVerificationId: z.preprocess(
      (value) => (value === "" || value === null ? undefined : value),
      uuid.optional(),
    ),
    giftCardId: z.preprocess(
      (value) => (value === "" || value === null ? undefined : value),
      uuid.optional(),
    ),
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

const optionalPin = z.preprocess(
  (value) =>
    typeof value === "string" && value.trim() === "" ? undefined : value,
  z
    .string()
    .trim()
    .regex(/^\d{4}$/, "PIN must be exactly 4 digits.")
    .optional(),
);

const optionalBadgeCode = z.preprocess(
  (value) =>
    typeof value === "string" && value.trim() === "" ? undefined : value,
  z
    .string()
    .trim()
    .max(32, "Badge code must be 32 characters or fewer.")
    .optional(),
);

const optionalNonNegAmount = z.preprocess(
  (value) =>
    value === "" || value === null || value === undefined ? 0 : value,
  z.coerce
    .number()
    .finite()
    .min(0, "Target cannot be negative.")
    .max(100_000_000, "Target is too large."),
);

const optionalPercent = z.preprocess(
  (value) =>
    value === "" || value === null || value === undefined ? 0 : value,
  z.coerce
    .number()
    .finite()
    .min(0, "Rate must be between 0 and 100%.")
    .max(100, "Rate must be between 0 and 100%."),
);

export const createSalesAssociateSchema = z.object({
  locationId: uuid,
  name: z
    .string()
    .trim()
    .min(1, "Associate name is required.")
    .max(80, "Associate name is too long."),
  pin: optionalPin,
  badgeCode: optionalBadgeCode,
  monthlyTarget: optionalNonNegAmount,
  commissionRatePct: optionalPercent,
  bonusRatePct: optionalPercent,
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
  pin: optionalPin,
  clearPin: z.preprocess(
    (value) => value === true || value === "true" || value === "on",
    z.boolean(),
  ),
  badgeCode: optionalBadgeCode,
  monthlyTarget: optionalNonNegAmount,
  commissionRatePct: optionalPercent,
  bonusRatePct: optionalPercent,
});

export const verifySalesAssociatePinSchema = z.object({
  locationId: uuid,
  pin: z
    .string()
    .trim()
    .regex(/^\d{4}$/, "Enter a 4-digit PIN."),
});

const optionalDateField = z.preprocess(
  (value) => (value === "" || value == null ? undefined : value),
  z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD.")
    .optional(),
);

const optionalMoneyField = z.preprocess(
  (value) => (value === "" || value == null ? undefined : value),
  posMoney.optional(),
);

const optionalIntField = z.preprocess(
  (value) => (value === "" || value == null ? undefined : value),
  z.coerce.number().int("Whole number required.").min(1).optional(),
);

export const createPosCouponSchema = z
  .object({
    code: z
      .string()
      .trim()
      .toUpperCase()
      .min(1, "Coupon code is required.")
      .max(40, "Code is too long.")
      .regex(/^[A-Z0-9_-]+$/, "Use letters, numbers, _ or -."),
    description: optionalText(120),
    discountType: z.enum(["percent", "amount"]),
    discountValue: z.coerce
      .number()
      .positive("Discount value must be > 0.")
      .max(100_000_000),
    minBillAmount: z.preprocess(
      (value) => (value === "" || value == null ? 0 : value),
      posMoney,
    ),
    maxDiscountAmount: optionalMoneyField,
    locationId: z.preprocess(
      (value) => (value === "" || value == null ? undefined : value),
      uuid.optional(),
    ),
    startsAt: optionalDateField,
    endsAt: optionalDateField,
    maxUses: optionalIntField,
  })
  .refine(
    (data) => data.discountType !== "percent" || data.discountValue <= 100,
    {
      path: ["discountValue"],
      message: "Percentage discount cannot exceed 100%.",
    },
  );

export const updatePosCouponSchema = createPosCouponSchema.safeExtend({
  couponId: uuid,
  isActive: z.preprocess(
    (value) => value === true || value === "true" || value === "on",
    z.boolean(),
  ),
});

export const validatePosCouponSchema = z.object({
  locationId: uuid,
  code: z.string().trim().min(1, "Enter a coupon code.").max(40),
  subtotal: z.coerce.number().min(0).max(100_000_000),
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
  tenders: z.array(returnTenderSchema).min(1, "Add a refund tender."),
  reason: z.string().trim().min(3, "Give a reason.").max(200),
});

export const invoiceThemes = [
  "classic",
  "modern",
  "luxury",
  "compact",
] as const;
export type InvoiceTheme = (typeof invoiceThemes)[number];

export const posSettingsSchema = z.object({
  locationId: uuid,
  receiptHeader: optionalText(120),
  gstin: optionalText(20),
  phone: optionalText(20),
  footerNote: optionalText(200),
  upiId: optionalText(100),
  upiPayeeName: optionalText(80),
  invoiceTheme: z.enum(invoiceThemes).default("classic"),
  invoiceAccent: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/, "Invalid accent colour.")
    .default("#0f172a"),
  invoiceTitle: z.string().trim().min(1).max(60).default("Tax Invoice"),
  showLogo: checkbox,
  showMrpSavings: checkbox,
  showGstSplit: checkbox,
  showAssociate: checkbox,
  showAmountWords: checkbox,
  showUpiQr: checkbox,
  termsText: optionalText(600),
  bankDetails: optionalText(400),
  signatureLabel: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .default("Authorised Signatory"),
});

export const createPosPromoSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Promo name is required.")
    .max(100, "Promo name is too long."),
  promoType: z.enum([
    "bogo",
    "threshold_amount",
    "threshold_percent",
    "brand_percent",
    "category_percent",
  ]),
  buyQty: z.preprocess(
    (v) => (v === "" || v == null ? 2 : v),
    z.coerce.number().int().min(1).max(100),
  ),
  getQty: z.preprocess(
    (v) => (v === "" || v == null ? 1 : v),
    z.coerce.number().int().min(1).max(100),
  ),
  getDiscountPct: z.preprocess(
    (v) => (v === "" || v == null ? 100 : v),
    z.coerce.number().min(0).max(100),
  ),
  minBillTotal: z.preprocess((v) => (v === "" || v == null ? 0 : v), posMoney),
  discountValue: z.preprocess((v) => (v === "" || v == null ? 0 : v), posMoney),
  targetBrand: optionalText(80),
  targetCategory: optionalText(80),
  locationId: z.preprocess(
    (value) => (value === "" || value == null ? undefined : value),
    uuid.optional(),
  ),
  startsAt: optionalDateField,
  endsAt: optionalDateField,
});

export const updatePosPromoSchema = createPosPromoSchema.safeExtend({
  promoId: uuid,
  isActive: z.preprocess(
    (value) => value === true || value === "true" || value === "on",
    z.boolean(),
  ),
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
export const createGiftCardSchema = z.object({
  code: z.preprocess(
    (v) => (v === "" || v == null ? undefined : String(v).trim().toUpperCase()),
    z.string().max(32).optional(),
  ),
  initialAmount: posMoney.refine((v) => v > 0, "Amount must be > 0."),
  issuedToName: optionalText(100),
  issuedToPhone: optionalText(20),
  expiresAt: optionalDateField,
});

export type CreateGiftCardInput = z.infer<typeof createGiftCardSchema>;
export type CreatePosPromoInput = z.infer<typeof createPosPromoSchema>;
export type UpdatePosPromoInput = z.infer<typeof updatePosPromoSchema>;
export type CreatePosCouponInput = z.infer<typeof createPosCouponSchema>;
export type UpdatePosCouponInput = z.infer<typeof updatePosCouponSchema>;
export type ValidatePosCouponInput = z.infer<typeof validatePosCouponSchema>;
export type CashMovementInput = z.infer<typeof cashMovementSchema>;
export type CloseShiftInput = z.infer<typeof closeShiftSchema>;
export type CustomerSearchInput = z.infer<typeof customerSearchSchema>;
export type CompleteSaleInput = z.infer<typeof completeSaleSchema>;
export type VoidSaleInput = z.infer<typeof voidSaleSchema>;
export type ReturnSaleInput = z.infer<typeof returnSaleSchema>;
export type PosSettingsInput = z.infer<typeof posSettingsSchema>;
