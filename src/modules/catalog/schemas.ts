import { z } from "zod";
import {
  checkbox,
  optionalInt,
  optionalMoney,
  optionalText,
  uuid,
} from "@/lib/validation/common";

export const productSchema = z.object({
  name: z.string().trim().min(1, "Product name is required.").max(160),
  brandName: optionalText(120),
  categoryName: optionalText(120),
  description: optionalText(500),
  hsnCode: optionalText(20),
  gstRate: z.coerce.number().min(0).max(100).default(0),
  mrp: optionalMoney,
  defaultCost: optionalMoney,
  trackBatches: checkbox,
  trackExpiry: checkbox,
  minShelfLifeDays: optionalInt,
});

export const variantSchema = z.object({
  productId: uuid,
  name: z.string().trim().min(1, "Variant name is required.").max(160),
  sku: z
    .string()
    .trim()
    .min(1, "SKU is required.")
    .max(64)
    .regex(
      /^[A-Za-z0-9._-]+$/,
      "Use letters, numbers, dot, dash or underscore.",
    ),
  shade: optionalText(80),
  size: optionalText(80),
  mrp: optionalMoney,
  defaultCost: optionalMoney,
  barcode: optionalText(64),
  barcodeKind: z
    .enum(["manufacturer", "internal", "legacy"])
    .default("manufacturer"),
  batchNo: optionalText(80),
  expiryDate: z.preprocess(
    (value) => (value === "" || value == null ? undefined : value),
    z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD.")
      .optional(),
  ),
});

export const updateProductSchema = productSchema.extend({
  productId: uuid,
  variantId: uuid.optional(),
});

export const updateVariantSchema = variantSchema
  .pick({
    name: true,
    sku: true,
    shade: true,
    size: true,
    mrp: true,
    defaultCost: true,
  })
  .extend({ variantId: uuid, productId: uuid });

export const barcodeSchema = z.object({
  variantId: uuid,
  productId: uuid,
  barcode: z.string().trim().min(1, "Barcode is required.").max(64),
  barcodeKind: z
    .enum(["manufacturer", "internal", "legacy"])
    .default("manufacturer"),
});

export const batchSchema = z.object({
  variantId: uuid,
  productId: uuid,
  batchNo: z.string().trim().min(1, "Batch number is required.").max(80),
  expiryDate: z.preprocess(
    (value) => (value === "" || value == null ? undefined : value),
    z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD.")
      .optional(),
  ),
});

const importBoolean = z.preprocess((value) => {
  if (typeof value === "boolean") return value;
  const text = String(value ?? "")
    .trim()
    .toLowerCase();
  return ["yes", "true", "1", "y"].includes(text);
}, z.boolean());

export const importRowSchema = z
  .object({
    productName: z.string().trim().min(1, "Product name is required.").max(160),
    brandName: optionalText(120),
    trackBatches: importBoolean,
    trackExpiry: importBoolean,
    sku: z
      .string()
      .trim()
      .min(1, "SKU is required.")
      .max(64)
      .regex(
        /^[A-Za-z0-9._-]+$/,
        "Use letters, numbers, dot, dash or underscore.",
      ),
    variantName: z.string().trim().min(1, "Variant name is required.").max(160),
    shade: optionalText(80),
    size: optionalText(80),
    mrp: optionalMoney,
    barcode: optionalText(64),
    batchNo: optionalText(80),
    expiryDate: z.preprocess(
      (value) => (value === "" || value == null ? undefined : value),
      z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD.")
        .optional(),
    ),
  })
  .superRefine((value, context) => {
    if (value.trackBatches && !value.batchNo) {
      context.addIssue({
        code: "custom",
        path: ["batchNo"],
        message: "Batch number is required for batch-tracked products.",
      });
    }
    if (value.trackExpiry && !value.expiryDate) {
      context.addIssue({
        code: "custom",
        path: ["expiryDate"],
        message: "Expiry date is required for expiry-tracked products.",
      });
    }
  });

export const catalogItemSchema = z
  .object({
    productName: z.string().trim().min(1, "Product name is required.").max(160),
    brandName: optionalText(120),
    categoryName: optionalText(120),
    description: optionalText(500),
    hsnCode: optionalText(20),
    gstRate: z.coerce.number().min(0).max(100).default(0),
    mrp: optionalMoney,
    defaultCost: optionalMoney,
    trackBatches: checkbox,
    trackExpiry: checkbox,
    minShelfLifeDays: optionalInt,
    sku: variantSchema.shape.sku,
    variantName: optionalText(160),
    shade: optionalText(80),
    size: optionalText(80),
    variantMrp: optionalMoney,
    variantCost: optionalMoney,
    barcode: optionalText(64),
    barcodeKind: z
      .enum(["manufacturer", "internal", "legacy"])
      .default("manufacturer"),
    batchNo: optionalText(80),
    expiryDate: z.preprocess(
      (value) => (value === "" || value == null ? undefined : value),
      z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD.")
        .optional(),
    ),
  })
  .superRefine((value, context) => {
    if (value.trackBatches && !value.batchNo) {
      context.addIssue({
        code: "custom",
        path: ["batchNo"],
        message: "Batch number is required for batch-tracked products.",
      });
    }
    if (value.trackExpiry && !value.expiryDate) {
      context.addIssue({
        code: "custom",
        path: ["expiryDate"],
        message: "Expiry date is required for expiry-tracked products.",
      });
    }
  });

export type CatalogItemInput = z.infer<typeof catalogItemSchema>;

export type ImportRowInput = z.infer<typeof importRowSchema>;

export type ProductInput = z.infer<typeof productSchema>;
export type VariantInput = z.infer<typeof variantSchema>;
export type UpdateProductInput = z.infer<typeof updateProductSchema>;
export type UpdateVariantInput = z.infer<typeof updateVariantSchema>;
export type BarcodeInput = z.infer<typeof barcodeSchema>;
export type BatchInput = z.infer<typeof batchSchema>;
