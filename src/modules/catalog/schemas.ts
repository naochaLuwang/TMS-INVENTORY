import { z } from "zod";
import {
  checkbox,
  optionalInt,
  optionalMoney,
  optionalPercent,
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
  sellingPrice: optionalMoney,
  presetDiscountPercent: optionalPercent,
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
  presetDiscountPercent: optionalPercent,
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

export const updateCatalogItemSchema = productSchema.extend({
  productId: uuid,
  variantId: uuid,
  sku: variantSchema.shape.sku,
  shade: optionalText(80),
  size: optionalText(80),
  variantPresetDiscountPercent: optionalPercent,
});

export const setCatalogPresetDiscountSchema = z.object({
  entity: z.enum(["brand", "category", "product", "variant"]),
  id: uuid,
  presetDiscountPercent: optionalPercent,
});

export const bulkSetCatalogPresetDiscountSchema = z.object({
  entity: z.enum(["brand", "category", "product", "variant"]),
  ids: z.array(uuid).min(1, "Select at least one item."),
  presetDiscountPercent: optionalPercent,
});

export const upsertCategorySchema = z.object({
  id: z.preprocess(
    (v) => (v === "" || v == null ? undefined : v),
    uuid.optional(),
  ),
  name: z
    .string()
    .trim()
    .min(1, "Category name is required.")
    .max(80, "Category name is too long."),
  parentId: z.preprocess(
    (v) => (v === "" || v == null ? undefined : v),
    uuid.optional(),
  ),
  slug: z.preprocess(
    (v) => (v === "" || v == null ? undefined : String(v).trim()),
    z.string().max(100).optional(),
  ),
  sortOrder: z.preprocess(
    (v) => (v === "" || v == null ? 0 : v),
    z.coerce.number().int().min(-9999).max(9999),
  ),
  description: z.preprocess(
    (v) => (v === "" || v == null ? undefined : String(v).trim()),
    z.string().max(300).optional(),
  ),
  isActive: z.preprocess(
    (v) => v === undefined || v === true || v === "true" || v === "on",
    z.boolean(),
  ),
});

export const mergeCategorySchema = z.object({
  sourceId: uuid,
  targetId: uuid,
});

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
  sellingPrice: optionalMoney,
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
    variantName: optionalText(160),
    shade: optionalText(80),
    size: optionalText(80),
    mrp: optionalMoney,
    sellingPrice: optionalMoney,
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
    sellingPrice: optionalMoney,
    presetDiscountPercent: optionalPercent,
    trackBatches: checkbox,
    trackExpiry: checkbox,
    minShelfLifeDays: optionalInt,
    sku: z.preprocess(
      (value) => (value === "" || value == null ? undefined : value),
      variantSchema.shape.sku.optional(),
    ),
    variantName: optionalText(160),
    shade: optionalText(80),
    size: optionalText(80),
    variantMrp: optionalMoney,
    variantCost: optionalMoney,
    variantPresetDiscountPercent: optionalPercent,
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

export type UpdateCatalogItemInput = z.infer<typeof updateCatalogItemSchema>;
export type SetCatalogPresetDiscountInput = z.infer<
  typeof setCatalogPresetDiscountSchema
>;
export type BulkSetCatalogPresetDiscountInput = z.infer<
  typeof bulkSetCatalogPresetDiscountSchema
>;
export type UpsertCategoryInput = z.infer<typeof upsertCategorySchema>;
export type MergeCategoryInput = z.infer<typeof mergeCategorySchema>;
export type BarcodeInput = z.infer<typeof barcodeSchema>;
export type BatchInput = z.infer<typeof batchSchema>;

export const catalogStatusSchema = z.object({
  entity: z.enum(["product", "variant"]),
  id: uuid,
  status: z.enum(["active", "archived"]),
  variantId: uuid,
});

export type CatalogStatusFormInput = z.infer<typeof catalogStatusSchema>;

export const updateBatchPriceSchema = z.object({
  batchId: uuid,
  variantId: uuid.optional(),
  sellingPrice: optionalMoney,
});

export type UpdateBatchPriceInput = z.infer<typeof updateBatchPriceSchema>;
