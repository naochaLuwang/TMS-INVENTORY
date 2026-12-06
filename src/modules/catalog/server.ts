import "server-only";

import { createClient } from "@/lib/supabase/server";
import { AppError, fromDbError } from "@/lib/errors/app-error";
import { firstIssue } from "@/lib/validation/common";
import { runOperation } from "@/lib/errors/run-operation";
import { importRowSchema } from "./schemas";
import type {
  BarcodeInput,
  BatchInput,
  CatalogItemInput,
  ProductInput,
  UpdateProductInput,
  UpdateVariantInput,
  VariantInput,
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
  status: string;
  barcodes: string[];
  batches: { id: string; batchNo: string | null; expiryDate: string | null }[];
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
      "id, sku, name, shade, size, mrp, default_cost, status, product_barcodes(barcode), product_batches(id, batch_no, expiry_date), products(id, name, description, hsn_code, gst_rate, mrp, default_cost, track_batches, track_expiry, min_shelf_life_days, status, brands(name), categories(name))",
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
      status: data.status as string,
      barcodes: barcodes.map((item) => item.barcode),
      batches: batches.map((batch) => ({
        id: batch.id,
        batchNo: batch.batch_no,
        expiryDate: batch.expiry_date,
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
          track_batches: input.trackBatches,
          track_expiry: input.trackExpiry,
          min_shelf_life_days: input.minShelfLifeDays ?? null,
        },
        variant: {
          sku: input.sku,
          name: input.variantName || input.productName,
          shade: input.shade ?? null,
          size: input.size ?? null,
          mrp: input.variantMrp ?? null,
          default_cost: input.variantCost ?? null,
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

export async function createProduct(
  input: ProductInput,
  idempotencyKey: string,
): Promise<{ product_id: string }> {
  return runOperation("catalog.product.create", async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("create_product", {
      p_payload: {
        name: input.name,
        brand_name: input.brandName ?? null,
        category_name: input.categoryName ?? null,
        description: input.description ?? null,
        hsn_code: input.hsnCode ?? null,
        gst_rate: input.gstRate,
        mrp: input.mrp ?? null,
        default_cost: input.defaultCost ?? null,
        track_batches: input.trackBatches,
        track_expiry: input.trackExpiry,
        min_shelf_life_days: input.minShelfLifeDays ?? null,
      },
      p_idempotency_key: idempotencyKey,
    });

    if (error) throw fromDbError(error);
    return data as { product_id: string };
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

        let productId: string;
        const { data: existingProduct } = await supabase
          .from("products")
          .select("id")
          .eq("name", row.productName)
          .limit(1)
          .maybeSingle();

        if (existingProduct) {
          productId = existingProduct.id as string;
        } else {
          const created = await createProduct(
            {
              name: row.productName,
              brandName: row.brandName,
              trackBatches: row.trackBatches,
              trackExpiry: row.trackExpiry,
              gstRate: 0,
            },
            crypto.randomUUID(),
          );
          productId = created.product_id;
        }

        await createVariant(
          {
            productId,
            sku: row.sku,
            name: row.variantName,
            shade: row.shade,
            size: row.size,
            mrp: row.mrp,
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

export async function updateProduct(
  input: UpdateProductInput,
  idempotencyKey: string,
): Promise<{ product_id: string }> {
  return runOperation("catalog.product.update", async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("update_product", {
      p_product_id: input.productId,
      p_payload: {
        name: input.name,
        brand_name: input.brandName ?? null,
        category_name: input.categoryName ?? null,
        description: input.description ?? null,
        hsn_code: input.hsnCode ?? null,
        gst_rate: input.gstRate,
        mrp: input.mrp ?? null,
        default_cost: input.defaultCost ?? null,
        track_batches: input.trackBatches,
        track_expiry: input.trackExpiry,
        min_shelf_life_days: input.minShelfLifeDays ?? null,
      },
      p_idempotency_key: idempotencyKey,
    });

    if (error) throw fromDbError(error);
    return data as { product_id: string };
  });
}

export async function updateVariant(
  input: UpdateVariantInput,
  idempotencyKey: string,
): Promise<{ variant_id: string }> {
  return runOperation("catalog.variant.update", async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("update_product_variant", {
      p_variant_id: input.variantId,
      p_payload: {
        sku: input.sku,
        name: input.name,
        shade: input.shade ?? null,
        size: input.size ?? null,
        mrp: input.mrp ?? null,
        default_cost: input.defaultCost ?? null,
      },
      p_idempotency_key: idempotencyKey,
    });

    if (error) throw fromDbError(error);
    return data as { variant_id: string };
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
      },
      p_idempotency_key: idempotencyKey,
    });

    if (error) throw fromDbError(error);
    return data as { batch_id: string };
  });
}

export async function createVariant(
  input: VariantInput,
  idempotencyKey: string,
): Promise<{ variant_id: string }> {
  return runOperation("catalog.variant.create", async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("create_product_variant", {
      p_payload: {
        product_id: input.productId,
        variant: {
          sku: input.sku,
          name: input.name,
          shade: input.shade ?? null,
          size: input.size ?? null,
          mrp: input.mrp ?? null,
          default_cost: input.defaultCost ?? null,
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
    return data as { variant_id: string };
  });
}
