import { z } from "zod";
import {
  optionalInt,
  optionalMoney,
  optionalText,
  quantity,
  uuid,
} from "@/lib/validation/common";

const optionalDate = z.preprocess(
  (value) => (value === "" || value == null ? undefined : value),
  z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD.")
    .optional(),
);

const requiredDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD.");

const money = z.coerce.number().min(0, "Must be zero or more.").max(1e12);

const optionalMoneyDefaultZero = z.preprocess(
  (value) => (value === "" || value == null ? undefined : value),
  money.optional(),
);

export const supplierSchema = z.object({
  code: z
    .string()
    .trim()
    .min(1, "Code is required.")
    .max(32)
    .regex(
      /^[A-Za-z0-9._-]+$/,
      "Use letters, numbers, dot, dash or underscore.",
    ),
  name: z.string().trim().min(1, "Supplier name is required.").max(160),
  contactName: optionalText(120),
  email: z.preprocess(
    (value) => (value === "" || value == null ? undefined : value),
    z.string().email("Enter a valid email.").max(160).optional(),
  ),
  phone: optionalText(40),
  address: optionalText(300),
  gstin: optionalText(20),
  paymentTerms: optionalText(120),
  leadTimeDays: optionalInt,
});

export const purchaseOrderLineSchema = z.object({
  variantId: uuid,
  orderedQty: quantity,
  unitCost: money,
  taxRate: optionalMoneyDefaultZero,
  discount: optionalMoneyDefaultZero,
  schemeType: z
    .enum(["none", "free_qty", "free_amount", "discount"])
    .default("none"),
  schemeQty: optionalInt,
  schemeValue: optionalMoneyDefaultZero,
  notes: optionalText(200),
});

export const purchaseOrderSchema = z.object({
  supplierId: uuid,
  locationId: uuid,
  requisitionId: z.preprocess(
    (value) => (value === "" || value == null ? undefined : value),
    z.string().uuid().optional(),
  ),
  expectedDate: optionalDate,
  terms: optionalText(300),
  notes: optionalText(300),
  lines: z.array(purchaseOrderLineSchema).min(1, "Add at least one line."),
});

export const goodsReceiptLineSchema = z
  .object({
    poItemId: uuid,
    variantId: uuid,
    qty: quantity,
    acceptedQty: z.coerce.number().int("Whole units only.").min(0),
    damagedQty: z.coerce.number().int("Whole units only.").min(0),
    rejectedQty: z.coerce.number().int("Whole units only.").min(0),
    unitCost: money,
    sellingPrice: optionalMoney,
    batchNo: optionalText(80),
    expiryDate: optionalDate,
    manufacturedOn: optionalDate,
  })
  .refine(
    (line) =>
      line.acceptedQty + line.damagedQty + line.rejectedQty === line.qty,
    {
      path: ["qty"],
      message: "Accepted + damaged + rejected must equal received quantity.",
    },
  );

export const goodsReceiptSchema = z.object({
  poId: uuid,
  receiptDate: optionalDate,
  supplierInvoiceNo: optionalText(80),
  supplierInvoiceDate: optionalDate,
  freightCost: optionalMoneyDefaultZero,
  dutyCost: optionalMoneyDefaultZero,
  otherCharges: optionalMoneyDefaultZero,
  landedCostMethod: z.enum(["by_value", "by_qty"]).default("by_value"),
  notes: optionalText(300),
  lines: z.array(goodsReceiptLineSchema).min(1, "Add at least one line."),
});

export const purchaseInvoiceLineSchema = z
  .object({
    variantId: uuid,
    qty: quantity,
    damagedQty: z.coerce
      .number()
      .int("Whole units only.")
      .min(0, "Must be zero or more.")
      .default(0),
    unitCost: money,
    sellingPrice: optionalMoney,
    batchNo: optionalText(80),
    expiryDate: optionalDate,
    manufacturedOn: optionalDate,
  })
  .refine((line) => line.damagedQty <= line.qty, {
    path: ["damagedQty"],
    message: "Damaged quantity cannot exceed received quantity.",
  });

export const purchaseInvoiceSchema = z.object({
  supplierId: uuid,
  locationId: uuid,
  receiptDate: optionalDate,
  supplierInvoiceNo: z
    .string()
    .trim()
    .min(1, "Supplier invoice number is required.")
    .max(80),
  supplierInvoiceDate: requiredDate,
  freightCost: optionalMoneyDefaultZero,
  dutyCost: optionalMoneyDefaultZero,
  otherCharges: optionalMoneyDefaultZero,
  landedCostMethod: z.enum(["by_value", "by_qty"]).default("by_value"),
  notes: optionalText(300),
  lines: z.array(purchaseInvoiceLineSchema).min(1, "Add at least one line."),
});

export const purchaseReturnLineSchema = z.object({
  grnItemId: uuid,
  returnQty: quantity,
  unitCost: optionalMoney,
});

export const purchaseReturnSchema = z.object({
  grnId: uuid,
  reason: z.string().trim().min(3, "Give a reason.").max(300),
  returnDate: optionalDate,
  notes: optionalText(300),
  lines: z.array(purchaseReturnLineSchema).min(1, "Add at least one line."),
});

export const requisitionLineSchema = z.object({
  variantId: uuid,
  qty: quantity,
  unitCost: optionalMoney,
  notes: optionalText(200),
});

export const requisitionSchema = z.object({
  locationId: uuid,
  supplierId: z.preprocess(
    (value) => (value === "" || value == null ? undefined : value),
    z.string().uuid().optional(),
  ),
  notes: optionalText(300),
  lines: z.array(requisitionLineSchema).min(1, "Add at least one line."),
});

export const transitionSchema = z.object({
  id: uuid,
  action: z.enum(["submit", "approve", "reject", "order", "cancel", "close"]),
  reason: optionalText(300),
});

export type SupplierInput = z.infer<typeof supplierSchema>;
export type PurchaseOrderInput = z.infer<typeof purchaseOrderSchema>;
export type GoodsReceiptInput = z.infer<typeof goodsReceiptSchema>;
export type PurchaseInvoiceInput = z.infer<typeof purchaseInvoiceSchema>;
export type PurchaseReturnInput = z.infer<typeof purchaseReturnSchema>;
export type RequisitionInput = z.infer<typeof requisitionSchema>;
