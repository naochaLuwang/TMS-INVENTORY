import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { can, getViewer } from "@/lib/auth/viewer";
import { istDayKey } from "@/lib/date-range";
import { listCatalogView } from "@/modules/catalog/server";
import { listBalances } from "@/modules/inventory/server";
import {
  effectiveCatalogPrice,
  filterCatalogRows,
  sortCatalogRows,
  type CatalogSort,
  type CatalogStockMap,
} from "@/lib/catalog-view";
import {
  toCsv,
  toXlsx,
  type ExportColumn,
  type ExportRow,
} from "@/modules/reporting/export";

const EXPORT_COLUMNS: ExportColumn[] = [
  { key: "sku", header: "SKU" },
  { key: "productName", header: "Product" },
  { key: "variantName", header: "Shade / Variant" },
  { key: "brandName", header: "Brand" },
  { key: "categoryName", header: "Category" },
  { key: "barcode", header: "Primary Barcode" },
  { key: "defaultCost", header: "Default Cost" },
  { key: "mrp", header: "MRP" },
  { key: "sellingPrice", header: "Selling Price" },
  { key: "effectivePrice", header: "Effective Price" },
  { key: "onHand", header: "Sellable On Hand" },
  { key: "reserved", header: "Reserved" },
  { key: "status", header: "Status" },
];

function parseSort(value: string | null): CatalogSort {
  if (
    value === "sku" ||
    value === "price_desc" ||
    value === "price_asc" ||
    value === "stock_desc" ||
    value === "stock_asc"
  ) {
    return value;
  }
  return "name";
}

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }
  const viewer = await getViewer();
  if (!can(viewer, "catalog.read")) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }

  const url = new URL(request.url);
  const format = url.searchParams.get("format") === "xlsx" ? "xlsx" : "csv";
  const q = (url.searchParams.get("q") ?? "").trim();
  const brand = (url.searchParams.get("brand") ?? "").trim();
  const category = (url.searchParams.get("category") ?? "").trim();
  const rawStatus = url.searchParams.get("status");
  const status =
    rawStatus === "all" ? "" : rawStatus === "archived" ? "archived" : "active";
  const rawTracking = url.searchParams.get("tracking");
  const tracking =
    rawTracking === "batches" || rawTracking === "expiry" ? rawTracking : "";
  const rawStock = url.searchParams.get("stock");
  const stock =
    rawStock === "in_stock" || rawStock === "out_of_stock" ? rawStock : "";
  const rawHygiene = url.searchParams.get("hygiene");
  const hygiene =
    rawHygiene === "missing_barcode" || rawHygiene === "missing_price"
      ? rawHygiene
      : "";
  const sort = parseSort(url.searchParams.get("sort"));

  const canReadStock = can(viewer, "inventory.read");
  const [rows, balanceSnapshot] = await Promise.all([
    listCatalogView(),
    canReadStock
      ? listBalances()
      : Promise.resolve({ rows: [], truncated: false }),
  ]);

  const stockByVariant: CatalogStockMap = new Map();
  for (const balance of balanceSnapshot.rows) {
    if (balance.classification !== "sellable") continue;
    const total = stockByVariant.get(balance.variantId) ?? {
      onHand: 0,
      reserved: 0,
    };
    total.onHand += balance.onHand;
    total.reserved += balance.reserved;
    stockByVariant.set(balance.variantId, total);
  }

  const filtered = sortCatalogRows(
    filterCatalogRows(
      rows,
      { term: q, brand, category, status, tracking, stock, hygiene },
      canReadStock ? stockByVariant : undefined,
    ),
    sort,
    canReadStock ? stockByVariant : undefined,
  );

  const exportRows: ExportRow[] = filtered.map((row) => {
    const totals = stockByVariant.get(row.id);
    return {
      sku: row.sku,
      productName: row.productName,
      variantName: row.name !== row.productName ? row.name : "",
      brandName: row.brandName,
      categoryName: row.categoryName,
      barcode: row.barcodes[0] ?? "",
      defaultCost: row.defaultCost ?? null,
      mrp: row.mrp ?? null,
      sellingPrice: row.sellingPrice ?? null,
      effectivePrice: effectiveCatalogPrice(row),
      onHand: canReadStock ? (totals?.onHand ?? 0) : null,
      reserved: canReadStock ? (totals?.reserved ?? 0) : null,
      status: row.status,
    };
  });

  const filename = `catalogue-${istDayKey()}.${format}`;
  if (format === "xlsx") {
    const buffer = toXlsx(EXPORT_COLUMNS, exportRows, "Catalogue");
    return new NextResponse(Buffer.from(buffer), {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  }

  const csv = toCsv(EXPORT_COLUMNS, exportRows);
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
