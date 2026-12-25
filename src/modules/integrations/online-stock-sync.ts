import "server-only";

import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireCapability } from "@/lib/auth/viewer";
import { AppError, fromDbError } from "@/lib/errors/app-error";
import { runOperation } from "@/lib/errors/run-operation";
import { createCatalogItem } from "@/modules/catalog/server";

function websiteAdminClient() {
  const url = process.env.WEBSITE_SUPABASE_URL;
  const key = process.env.WEBSITE_SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new AppError(
      "INTERNAL",
      "Online store credentials are not configured.",
      503,
    );
  }
  return createSupabaseClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

type WebsiteProductRow = {
  id: string;
  name: string;
  brand: string | null;
  base_price: number | string | null;
  status: string;
  product_categories:
    | {
        categories: { name: string } | { name: string }[] | null;
      }[]
    | null;
  product_variants:
    | {
        id: string;
        title: string | null;
        barcode: string | null;
        price: number | string | null;
        mrp?: number | string | null;
        is_default?: boolean | null;
      }[]
    | null;
};

export type ProductSyncSummary = {
  created: number;
  linked: number;
  alreadyMapped: number;
  skippedNoBarcode: number;
  totalOnlineVariants: number;
};

function flattenedProductName(
  productName: string,
  variantTitle: string | null,
  variantCount: number,
): string {
  const base = productName.trim();
  const v = (variantTitle ?? "").trim();
  if (
    !v ||
    v.toLowerCase() === "default" ||
    v.toLowerCase() === "default title" ||
    v.toLowerCase() === base.toLowerCase() ||
    (variantCount === 1 && !v)
  ) {
    return base;
  }
  return `${base} - ${v}`;
}

export async function syncOnlineProductsToTms(): Promise<ProductSyncSummary> {
  return runOperation("online.products.sync", async () => {
    await requireCapability("catalog.write");
    const web = websiteAdminClient();
    const supabase = await createClient();

    const { data: webProducts, error: webErr } = await web
      .from("products")
      .select(
        "id, name, brand, base_price, status, product_categories(categories(name)), product_variants(id, title, barcode, price, is_default)",
      )
      .eq("status", "active")
      .order("name");

    if (webErr) {
      throw new AppError(
        "INTERNAL",
        `Could not read online products: ${webErr.message}`,
        502,
      );
    }

    const [mappingsRes, barcodesRes] = await Promise.all([
      supabase
        .from("external_product_mappings")
        .select("external_variant_id, variant_id"),
      supabase.from("product_barcodes").select("barcode, variant_id"),
    ]);

    if (mappingsRes.error) throw fromDbError(mappingsRes.error);
    if (barcodesRes.error) throw fromDbError(barcodesRes.error);

    const mappedByExtVariant = new Map<string, string>();
    const mappedByTmsVariant = new Set<string>();
    for (const m of mappingsRes.data ?? []) {
      mappedByExtVariant.set(m.external_variant_id, m.variant_id);
      mappedByTmsVariant.add(m.variant_id);
    }

    const variantByBarcode = new Map<string, string>();
    for (const b of barcodesRes.data ?? []) {
      variantByBarcode.set(b.barcode.trim().toUpperCase(), b.variant_id);
    }

    let created = 0;
    let linked = 0;
    let alreadyMapped = 0;
    let skippedNoBarcode = 0;
    let totalOnlineVariants = 0;

    for (const prod of (webProducts ?? []) as WebsiteProductRow[]) {
      const variants = prod.product_variants ?? [];
      const firstCatJoin = (prod.product_categories ?? [])[0];
      const catObj = firstCatJoin
        ? Array.isArray(firstCatJoin.categories)
          ? firstCatJoin.categories[0]
          : firstCatJoin.categories
        : null;
      const categoryName = catObj?.name?.trim() || undefined;
      const brandName = prod.brand?.trim() || undefined;

      for (const v of variants) {
        totalOnlineVariants += 1;
        if (mappedByExtVariant.has(v.id)) {
          alreadyMapped += 1;
          continue;
        }

        const cleanBarcode = v.barcode?.trim() || "";
        if (!cleanBarcode) {
          skippedNoBarcode += 1;
          continue;
        }

        const barcodeKey = cleanBarcode.toUpperCase();
        const existingVariantId = variantByBarcode.get(barcodeKey);

        if (existingVariantId && !mappedByTmsVariant.has(existingVariantId)) {
          const { error: linkErr } = await supabase
            .from("external_product_mappings")
            .insert({
              external_product_id: prod.id,
              external_variant_id: v.id,
              external_barcode: cleanBarcode,
              variant_id: existingVariantId,
            });
          if (linkErr) throw fromDbError(linkErr);
          mappedByExtVariant.set(v.id, existingVariantId);
          mappedByTmsVariant.add(existingVariantId);
          linked += 1;
          continue;
        }

        const name = flattenedProductName(prod.name, v.title, variants.length);
        const priceNum = Number(v.price ?? prod.base_price ?? 0);
        const mrpNum = Number(v.mrp ?? priceNum);

        const createdItem = await createCatalogItem(
          {
            productName: name.slice(0, 160),
            brandName,
            categoryName,
            description: undefined,
            hsnCode: undefined,
            gstRate: 0,
            mrp: mrpNum > 0 ? mrpNum : undefined,
            defaultCost: undefined,
            sellingPrice: priceNum > 0 ? priceNum : undefined,
            trackBatches: false,
            trackExpiry: false,
            minShelfLifeDays: undefined,
            sku: undefined,
            variantName: name.slice(0, 120),
            shade: v.title?.trim() || undefined,
            size: undefined,
            variantMrp: mrpNum > 0 ? mrpNum : undefined,
            variantCost: undefined,
            barcode: cleanBarcode,
            barcodeKind: "manufacturer",
            batchNo: undefined,
            expiryDate: undefined,
          },
          `sync-online:${v.id}`,
        );

        const { error: mapErr } = await supabase
          .from("external_product_mappings")
          .insert({
            external_product_id: prod.id,
            external_variant_id: v.id,
            external_barcode: cleanBarcode,
            variant_id: createdItem.variant_id,
          });
        if (mapErr) throw fromDbError(mapErr);

        mappedByExtVariant.set(v.id, createdItem.variant_id);
        mappedByTmsVariant.add(createdItem.variant_id);
        variantByBarcode.set(barcodeKey, createdItem.variant_id);
        created += 1;
      }
    }

    return {
      created,
      linked,
      alreadyMapped,
      skippedNoBarcode,
      totalOnlineVariants,
    };
  });
}

export async function pushOnlineStockToStore(
  variantIds?: string[],
): Promise<{ updated: number }> {
  if (
    !process.env.WEBSITE_SUPABASE_URL ||
    !process.env.WEBSITE_SUPABASE_SERVICE_ROLE_KEY
  ) {
    return { updated: 0 };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_online_stock_snapshot", {
    p_variant_ids: variantIds && variantIds.length > 0 ? variantIds : null,
  });
  if (error) throw fromDbError(error);

  const rows = (Array.isArray(data) ? data : []) as Array<{
    variant_id: string;
    external_variant_id: string;
    available_qty: number;
  }>;

  if (rows.length === 0) return { updated: 0 };

  const web = websiteAdminClient();
  const nowIso = new Date().toISOString();
  let updated = 0;

  for (const row of rows) {
    const qty = Math.max(0, Math.floor(Number(row.available_qty ?? 0)));
    const { error: webErr, count } = await web
      .from("product_variants")
      .update({ stock: qty }, { count: "exact" })
      .eq("id", row.external_variant_id)
      .eq("inventory_owner", "tms");
    if (!webErr && (count ?? 0) > 0) {
      updated += 1;
      await supabase
        .from("external_product_mappings")
        .update({ last_synced_stock: qty, last_synced_at: nowIso })
        .eq("variant_id", row.variant_id);
    }
  }

  return { updated };
}

export async function getOnlineAutoPushEnabled(): Promise<boolean> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("integration_settings")
    .select("enabled")
    .eq("key", "online_stock_auto_push")
    .maybeSingle();
  if (error || !data) return false;
  return Boolean(data.enabled);
}

export async function setOnlineAutoPushEnabled(enabled: boolean) {
  await requireCapability("catalog.write");
  const supabase = await createClient();
  const { error } = await supabase
    .from("integration_settings")
    .upsert({ key: "online_stock_auto_push", enabled }, { onConflict: "key" });
  if (error) throw fromDbError(error);
}

/** Non-throwing wrapper for post-mutation live stock pushes. */
export async function safePushOnlineStock(variantIds?: string[]) {
  try {
    const enabled = await getOnlineAutoPushEnabled();
    if (!enabled) return;
    await pushOnlineStockToStore(variantIds);
  } catch {
    // Non-fatal: stock push can be reconciled anytime from /catalogue.
  }
}

/**
 * Service-role stock push for webhook / server-to-server calls without a user session.
 */
export async function pushOnlineStockFromAdmin(
  externalVariantIds?: string[],
): Promise<{ updated: number }> {
  if (
    !process.env.WEBSITE_SUPABASE_URL ||
    !process.env.WEBSITE_SUPABASE_SERVICE_ROLE_KEY
  ) {
    return { updated: 0 };
  }

  const admin = createAdminClient();
  const { data: setting } = await admin
    .from("integration_settings")
    .select("enabled")
    .eq("key", "online_stock_auto_push")
    .maybeSingle();
  if (!setting?.enabled) return { updated: 0 };

  let mapQuery = admin
    .from("external_product_mappings")
    .select("variant_id, external_variant_id");
  if (externalVariantIds && externalVariantIds.length > 0) {
    mapQuery = mapQuery.in("external_variant_id", externalVariantIds);
  }
  const { data: mappings, error: mapErr } = await mapQuery;
  if (mapErr || !mappings || mappings.length === 0) return { updated: 0 };

  const variantIds = mappings.map((m) => m.variant_id);
  const { data: locs } = await admin
    .from("locations")
    .select("id, online_fulfillment_enabled")
    .eq("is_active", true)
    .eq("is_system", false);
  const onlineLocIds = (locs ?? [])
    .filter((l) =>
      Boolean(
        (l as typeof l & { online_fulfillment_enabled?: boolean })
          .online_fulfillment_enabled,
      ),
    )
    .map((l) => l.id);

  const availByVariant = new Map<string, number>();
  if (onlineLocIds.length > 0) {
    const { data: balances } = await admin
      .from("inventory_balances")
      .select(
        "variant_id, on_hand, reserved, batch:product_batches(expiry_date)",
      )
      .in("variant_id", variantIds)
      .in("location_id", onlineLocIds)
      .eq("classification", "sellable");

    const todayIst = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());

    for (const row of balances ?? []) {
      const batch = Array.isArray(row.batch) ? row.batch[0] : row.batch;
      if (batch?.expiry_date && batch.expiry_date < todayIst) continue;
      const avail = Math.max(
        0,
        Number(row.on_hand ?? 0) - Number(row.reserved ?? 0),
      );
      availByVariant.set(
        row.variant_id,
        (availByVariant.get(row.variant_id) ?? 0) + avail,
      );
    }
  }

  const web = websiteAdminClient();
  const nowIso = new Date().toISOString();
  let updated = 0;
  for (const m of mappings) {
    const qty = Math.max(0, Math.floor(availByVariant.get(m.variant_id) ?? 0));
    const { error: webErr, count } = await web
      .from("product_variants")
      .update({ stock: qty }, { count: "exact" })
      .eq("id", m.external_variant_id)
      .eq("inventory_owner", "tms");
    if (!webErr && (count ?? 0) > 0) {
      updated += 1;
      await admin
        .from("external_product_mappings")
        .update({ last_synced_stock: qty, last_synced_at: nowIso })
        .eq("variant_id", m.variant_id);
    }
  }
  return { updated };
}
