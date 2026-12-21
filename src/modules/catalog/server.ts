import "server-only";

import { createClient } from "@/lib/supabase/server";
import { AppError, fromDbError } from "@/lib/errors/app-error";
import { firstIssue } from "@/lib/validation/common";
import { runOperation } from "@/lib/errors/run-operation";
import { importRowSchema } from "./schemas";
import type { CatalogRow as CatalogViewRow } from "@/lib/catalog-view";
import type {
  BarcodeInput,
  BatchInput,
  CatalogItemInput,
  SetCatalogPresetDiscountInput,
  UpdateBatchPriceInput,
  UpdateCatalogItemInput,
} from "./schemas";

type Nested<T> = T | T[] | null;

function one<T>(value: Nested<T>): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

export type VariantRow = {
  id: string;
  sku: string;
  name: string;
  shade: string | null;
  size: string | null;
  mrp: number | null;
  defaultCost: number | null;
  sellingPrice: number | null;
  presetDiscountPercent: number | null;
  status: string;
  barcodes: string[];
  batches: {
    id: string;
    batchNo: string | null;
    expiryDate: string | null;
    sellingPrice: number | null;
  }[];
};

export type ProductDetail = {
  id: string;
  name: string;
  description: string | null;
  brandName: string;
  categoryName: string;
  hsnCode: string | null;
  gstRate: number;
  mrp: number | null;
  defaultCost: number | null;
  sellingPrice: number | null;
  presetDiscountPercent: number | null;
  trackBatches: boolean;
  trackExpiry: boolean;
  minShelfLifeDays: number | null;
  status: string;
  variants: VariantRow[];
};

export type CatalogRow = {
  id: string;
  sku: string;
  name: string;
  shade: string | null;
  size: string | null;
  mrp: number | null;
  productName: string;
  trackBatches: boolean;
  trackExpiry: boolean;
  barcodes: string[];
  batches: { id: string; batchNo: string | null; expiryDate: string | null }[];
};

export type CatalogItemDetail = {
  product: ProductDetail;
  variant: VariantRow;
};

export async function getCatalogItem(
  id: string,
): Promise<CatalogItemDetail | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("product_variants")
    .select(
      "id, sku, name, shade, size, mrp, default_cost, selling_price, preset_discount_percent, status, product_barcodes(barcode), product_batches(id, batch_no, expiry_date, selling_price), products(id, name, description, hsn_code, gst_rate, mrp, default_cost, selling_price, preset_discount_percent, track_batches, track_expiry, min_shelf_life_days, status, brands(name), categories(name))",
    )
    .eq("id", id)
    .maybeSingle();

  if (error) throw fromDbError(error);
  if (!data) return null;

  const product = one(
    data.products as Nested<{
      id: string;
      name: string;
      description: string | null;
      hsn_code: string | null;
      gst_rate: number;
      mrp: number | null;
      default_cost: number | null;
      selling_price: number | null;
      preset_discount_percent: number | null;
      track_batches: boolean;
      track_expiry: boolean;
      min_shelf_life_days: number | null;
      status: string;
      brands: Nested<{ name: string }>;
      categories: Nested<{ name: string }>;
    }>,
  );
  if (!product) return null;

  const brand = one(product.brands);
  const category = one(product.categories);
  const barcodes = (data.product_barcodes ?? []) as { barcode: string }[];
  const batches = (data.product_batches ?? []) as {
    id: string;
    batch_no: string | null;
    expiry_date: string | null;
    selling_price: number | null;
  }[];

  return {
    product: {
      id: product.id,
      name: product.name,
      description: product.description,
      brandName: brand?.name ?? "",
      categoryName: category?.name ?? "",
      hsnCode: product.hsn_code,
      gstRate: Number(product.gst_rate),
      mrp: product.mrp == null ? null : Number(product.mrp),
      defaultCost:
        product.default_cost == null ? null : Number(product.default_cost),
      sellingPrice:
        product.selling_price == null ? null : Number(product.selling_price),
      presetDiscountPercent:
        product.preset_discount_percent == null
          ? null
          : Number(product.preset_discount_percent),
      trackBatches: product.track_batches,
      trackExpiry: product.track_expiry,
      minShelfLifeDays: product.min_shelf_life_days,
      status: product.status,
      variants: [],
    },
    variant: {
      id: data.id as string,
      sku: data.sku as string,
      name: data.name as string,
      shade: data.shade as string | null,
      size: data.size as string | null,
      mrp: data.mrp == null ? null : Number(data.mrp),
      defaultCost: data.default_cost == null ? null : Number(data.default_cost),
      sellingPrice:
        data.selling_price == null ? null : Number(data.selling_price),
      presetDiscountPercent:
        data.preset_discount_percent == null
          ? null
          : Number(data.preset_discount_percent),
      status: data.status as string,
      barcodes: barcodes.map((item) => item.barcode),
      batches: batches.map((batch) => ({
        id: batch.id,
        batchNo: batch.batch_no,
        expiryDate: batch.expiry_date,
        sellingPrice:
          batch.selling_price == null ? null : Number(batch.selling_price),
      })),
    },
  };
}

export async function createCatalogItem(
  input: CatalogItemInput,
  idempotencyKey: string,
): Promise<{ product_id: string; variant_id: string }> {
  return runOperation("catalog.item.create", async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("create_catalog_item", {
      p_payload: {
        product: {
          name: input.productName,
          brand_name: input.brandName ?? null,
          category_name: input.categoryName ?? null,
          hsn_code: input.hsnCode ?? null,
          gst_rate: input.gstRate,
          mrp: input.mrp ?? null,
          default_cost: input.defaultCost ?? null,
          selling_price: input.sellingPrice ?? null,
          preset_discount_percent: input.presetDiscountPercent ?? null,
          track_batches: input.trackBatches,
          track_expiry: input.trackExpiry,
          min_shelf_life_days: input.minShelfLifeDays ?? null,
        },
        variant: {
          sku: input.sku ?? null,
          name: input.variantName || input.productName,
          shade: input.shade ?? null,
          size: input.size ?? null,
          mrp: input.variantMrp ?? input.mrp ?? null,
          default_cost: input.variantCost ?? input.defaultCost ?? null,
          selling_price: input.sellingPrice ?? null,
          preset_discount_percent: input.variantPresetDiscountPercent ?? null,
        },
        barcode: input.barcode
          ? { barcode: input.barcode, kind: input.barcodeKind }
          : null,
        batch: input.batchNo
          ? { batch_no: input.batchNo, expiry_date: input.expiryDate ?? null }
          : null,
      },
      p_idempotency_key: idempotencyKey,
    });

    if (error) throw fromDbError(error);
    return data as { product_id: string; variant_id: string };
  });
}

export async function listCatalog(): Promise<CatalogRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("product_variants")
    .select(
      "id, sku, name, shade, size, mrp, products(name, track_batches, track_expiry), product_barcodes(barcode), product_batches(id, batch_no, expiry_date)",
    )
    .order("sku");

  if (error) throw fromDbError(error);

  return (data ?? []).map((row) => {
    const product = one(
      row.products as Nested<{
        name: string;
        track_batches: boolean;
        track_expiry: boolean;
      }>,
    );
    const barcodes = (row.product_barcodes ?? []) as { barcode: string }[];
    const batches = (row.product_batches ?? []) as {
      id: string;
      batch_no: string | null;
      expiry_date: string | null;
    }[];

    return {
      id: row.id as string,
      sku: row.sku as string,
      name: row.name as string,
      shade: row.shade as string | null,
      size: row.size as string | null,
      mrp: row.mrp as number | null,
      productName: product?.name ?? "",
      trackBatches: product?.track_batches ?? false,
      trackExpiry: product?.track_expiry ?? false,
      barcodes: barcodes.map((item) => item.barcode),
      batches: batches.map((batch) => ({
        id: batch.id,
        batchNo: batch.batch_no,
        expiryDate: batch.expiry_date,
      })),
    };
  });
}

export async function listCatalogView(): Promise<CatalogViewRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("product_variants")
    .select(
      "id, product_id, sku, name, shade, size, mrp, default_cost, selling_price, status, products(name, status, mrp, default_cost, selling_price, track_batches, track_expiry, brands(name), categories(name)), product_barcodes(barcode), product_batches(expiry_date)",
    )
    .order("sku");

  if (error) throw fromDbError(error);

  return (data ?? []).map((row) => {
    const product = one(
      row.products as Nested<{
        name: string;
        status: string;
        mrp: number | null;
        default_cost: number | null;
        selling_price: number | null;
        track_batches: boolean;
        track_expiry: boolean;
        brands: Nested<{ name: string }>;
        categories: Nested<{ name: string }>;
      }>,
    );
    const barcodes = (row.product_barcodes ?? []) as { barcode: string }[];
    const batches = (row.product_batches ?? []) as {
      expiry_date: string | null;
    }[];
    const earliestExpiry =
      batches
        .map((batch) => batch.expiry_date)
        .filter((date): date is string => date !== null)
        .sort()[0] ?? null;

    const mrp =
      row.mrp != null
        ? Number(row.mrp)
        : product?.mrp != null
          ? Number(product.mrp)
          : null;
    const defaultCost =
      row.default_cost != null
        ? Number(row.default_cost)
        : product?.default_cost != null
          ? Number(product.default_cost)
          : null;
    const sellingPrice =
      row.selling_price != null
        ? Number(row.selling_price)
        : product?.selling_price != null
          ? Number(product.selling_price)
          : null;

    return {
      id: row.id as string,
      productId: row.product_id as string,
      sku: row.sku as string,
      name: row.name as string,
      shade: row.shade as string | null,
      size: row.size as string | null,
      mrp,
      defaultCost,
      sellingPrice,
      status: row.status as string,
      productName: product?.name ?? "",
      productStatus: product?.status ?? "active",
      brandName: one(product?.brands)?.name ?? "",
      categoryName: one(product?.categories)?.name ?? "",
      trackBatches: product?.track_batches ?? false,
      trackExpiry: product?.track_expiry ?? false,
      barcodes: barcodes.map((item) => item.barcode),
      batchCount: batches.length,
      earliestExpiry,
    };
  });
}

export type CatalogPresetDiscountRow = {
  id: string;
  name: string;
  presetDiscountPercent: number | null;
};

export async function listCatalogPresetDiscounts(): Promise<{
  brands: CatalogPresetDiscountRow[];
  categories: CatalogPresetDiscountRow[];
}> {
  const supabase = await createClient();
  const [brandResult, categoryResult] = await Promise.all([
    supabase
      .from("brands")
      .select("id, name, preset_discount_percent")
      .order("name"),
    supabase
      .from("categories")
      .select("id, name, preset_discount_percent")
      .order("name"),
  ]);
  if (brandResult.error) throw fromDbError(brandResult.error);
  if (categoryResult.error) throw fromDbError(categoryResult.error);

  function mapRows(
    rows:
      | {
          id: string;
          name: string;
          preset_discount_percent: number | null;
        }[]
      | null,
  ): CatalogPresetDiscountRow[] {
    return (rows ?? []).map((row) => ({
      id: row.id,
      name: row.name,
      presetDiscountPercent:
        row.preset_discount_percent == null
          ? null
          : Number(row.preset_discount_percent),
    }));
  }

  return {
    brands: mapRows(brandResult.data),
    categories: mapRows(categoryResult.data),
  };
}

export async function setCatalogPresetDiscount(
  input: SetCatalogPresetDiscountInput,
  idempotencyKey: string,
): Promise<{
  entity: "brand" | "category";
  id: string;
  preset_discount_percent: number | null;
}> {
  return runOperation(`catalog.preset_discount.${input.entity}`, async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("set_catalog_preset_discount", {
      p_entity: input.entity,
      p_id: input.id,
      p_preset_discount_percent: input.presetDiscountPercent ?? null,
      p_idempotency_key: idempotencyKey,
    });
    if (error) throw fromDbError(error);
    return data as {
      entity: "brand" | "category";
      id: string;
      preset_discount_percent: number | null;
    };
  });
}

export type CatalogStatusInput = {
  entity: "product" | "variant";
  id: string;
  status: "active" | "archived";
};

export async function setCatalogStatus(
  input: CatalogStatusInput,
  idempotencyKey: string,
): Promise<{ entity: string; id: string; status: string }> {
  return runOperation(`catalog.status.${input.entity}`, async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("set_catalog_status", {
      p_entity: input.entity,
      p_id: input.id,
      p_status: input.status,
      p_idempotency_key: idempotencyKey,
    });

    if (error) throw fromDbError(error);
    return data as { entity: string; id: string; status: string };
  });
}

export type ImportResult = {
  rowNumber: number;
  sku: string;
  status: "created" | "failed";
  message?: string;
};

export async function importCatalogItems(
  rawRows: unknown[],
): Promise<ImportResult[]> {
  return runOperation("catalog.import", async () => {
    const supabase = await createClient();
    const results: ImportResult[] = [];

    for (const [index, raw] of rawRows.entries()) {
      const rowNumber =
        typeof raw === "object" && raw !== null && "rowNumber" in raw
          ? Number((raw as { rowNumber?: unknown }).rowNumber) || index + 1
          : index + 1;
      const parsed = importRowSchema.safeParse(raw);
      if (!parsed.success) {
        results.push({
          rowNumber,
          sku: "",
          status: "failed",
          message: firstIssue(parsed.error),
        });
        continue;
      }

      const row = parsed.data;
      try {
        const { data: existingProduct } = await supabase
          .from("products")
          .select("id")
          .eq("name", row.productName)
          .limit(1)
          .maybeSingle();
        if (existingProduct) {
          throw new AppError(
            "CONFLICT",
            "A product with this name already exists. Give each row a unique product name.",
          );
        }

        const { data: existingVariant } = await supabase
          .from("product_variants")
          .select("id")
          .eq("sku", row.sku)
          .maybeSingle();
        if (existingVariant) {
          throw new AppError("CONFLICT", "SKU already exists.");
        }

        if (row.barcode) {
          const { data: existingBarcode } = await supabase
            .from("product_barcodes")
            .select("id")
            .eq("barcode", row.barcode)
            .maybeSingle();
          if (existingBarcode) {
            throw new AppError("CONFLICT", "Barcode already exists.");
          }
        }

        await createCatalogItem(
          {
            productName: row.productName,
            brandName: row.brandName,
            description: undefined,
            hsnCode: undefined,
            gstRate: 0,
            mrp: row.mrp,
            defaultCost: undefined,
            sellingPrice: row.sellingPrice,
            trackBatches: row.trackBatches,
            trackExpiry: row.trackExpiry,
            minShelfLifeDays: undefined,
            sku: row.sku,
            variantName: row.productName,
            shade: row.shade,
            size: row.size,
            variantMrp: row.mrp,
            variantCost: undefined,
            barcode: row.barcode,
            barcodeKind: "manufacturer",
            batchNo: row.batchNo,
            expiryDate: row.expiryDate,
          },
          crypto.randomUUID(),
        );
        results.push({ rowNumber, sku: row.sku, status: "created" });
      } catch (error) {
        const appError =
          error instanceof AppError
            ? error
            : new AppError("INTERNAL", "Something went wrong.", 500);
        results.push({
          rowNumber,
          sku: row.sku,
          status: "failed",
          message: appError.message,
        });
      }
    }

    return results;
  });
}

export async function updateCatalogItem(
  input: UpdateCatalogItemInput,
  idempotencyKey: string,
): Promise<{ product_id: string; variant_id: string }> {
  return runOperation("catalog.item.update", async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("update_catalog_item", {
      p_product_id: input.productId,
      p_variant_id: input.variantId,
      p_payload: {
        name: input.name,
        brand_name: input.brandName ?? null,
        category_name: input.categoryName ?? null,
        description: input.description ?? null,
        hsn_code: input.hsnCode ?? null,
        gst_rate: input.gstRate,
        mrp: input.mrp ?? null,
        default_cost: input.defaultCost ?? null,
        selling_price: input.sellingPrice ?? null,
        preset_discount_percent: input.presetDiscountPercent ?? null,
        track_batches: input.trackBatches,
        track_expiry: input.trackExpiry,
        min_shelf_life_days: input.minShelfLifeDays ?? null,
        sku: input.sku,
        shade: input.shade ?? null,
        size: input.size ?? null,
        variant_preset_discount_percent:
          input.variantPresetDiscountPercent ?? null,
      },
      p_idempotency_key: idempotencyKey,
    });

    if (error) throw fromDbError(error);
    return data as { product_id: string; variant_id: string };
  });
}

export async function addBarcode(
  input: BarcodeInput,
  idempotencyKey: string,
): Promise<{ barcode_id: string }> {
  return runOperation("catalog.barcode.create", async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("add_variant_barcode", {
      p_variant_id: input.variantId,
      p_barcode: input.barcode,
      p_kind: input.barcodeKind,
      p_idempotency_key: idempotencyKey,
    });

    if (error) throw fromDbError(error);
    return data as { barcode_id: string };
  });
}

export async function addBatch(
  input: BatchInput,
  idempotencyKey: string,
): Promise<{ batch_id: string }> {
  return runOperation("catalog.batch.create", async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("add_variant_batch", {
      p_variant_id: input.variantId,
      p_payload: {
        batch_no: input.batchNo,
        expiry_date: input.expiryDate ?? null,
        selling_price: input.sellingPrice ?? null,
      },
      p_idempotency_key: idempotencyKey,
    });

    if (error) throw fromDbError(error);
    return data as { batch_id: string };
  });
}

export async function updateBatchPrice(
  input: UpdateBatchPriceInput,
  idempotencyKey: string,
): Promise<{ batch_id: string; selling_price: number | null }> {
  return runOperation("catalog.batch.update_price", async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("update_batch_selling_price", {
      p_batch_id: input.batchId,
      p_selling_price: input.sellingPrice ?? null,
      p_idempotency_key: idempotencyKey,
    });

    if (error) throw fromDbError(error);
    return data as { batch_id: string; selling_price: number | null };
  });
}
