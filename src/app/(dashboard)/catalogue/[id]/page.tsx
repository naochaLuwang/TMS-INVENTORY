import Link from "next/link";
import { notFound } from "next/navigation";
import { getCatalogItem } from "@/modules/catalog/server";
import { listMovementsForVariants } from "@/modules/inventory/server";
import { formatDate, formatDateTime, formatMoney } from "@/lib/format";
import { backLinkClass, buttonLinkClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { DataTable, type Column } from "@/components/ui/data-table";
import { MovementQuantity } from "@/components/ui/movement-quantity";
import { movementRouteLabel, movementTypeLabel } from "@/lib/movements";
import type { MovementRow } from "@/modules/inventory/server";

const movementColumns: Column<MovementRow>[] = [
  {
    key: "when",
    header: "Date and time",
    primary: true,
    cell: (row) => (
      <span className="text-muted-foreground text-[12.5px]">
        {formatDateTime(row.createdAt)}
      </span>
    ),
  },
  {
    key: "type",
    header: "Type",
    cell: (row) => movementTypeLabel(row.movementType),
  },
  {
    key: "route",
    header: "From / to",
    cell: (row) => movementRouteLabel(row),
  },
  {
    key: "batch",
    header: "Batch",
    cell: (row) => row.batchNo ?? "—",
  },
  {
    key: "qty",
    header: "Qty",
    align: "right",
    cell: (row) => (
      <MovementQuantity
        movementType={row.movementType}
        signedQty={row.signedQty}
      />
    ),
  },
  {
    key: "reference",
    header: "Reference / reason",
    hideOnMobile: true,
    cell: (row) => (
      <span className="text-muted-foreground">
        {row.referenceNo ?? row.reason ?? "—"}
      </span>
    ),
  },
];

export default async function ProductPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const item = await getCatalogItem(id);
  if (!item) notFound();

  const { product, variant } = item;
  const movements = await listMovementsForVariants([variant.id]);
  const mrp = variant.mrp ?? product.mrp;
  const cost = variant.defaultCost ?? product.defaultCost;

  const facts = [
    { label: "SKU", value: variant.sku, mono: true },
    {
      label: "Shade / size",
      value: [variant.shade, variant.size].filter(Boolean).join(" · ") || "—",
    },
    { label: "Brand", value: product.brandName || "—" },
    { label: "Category", value: product.categoryName || "—" },
    { label: "HSN", value: product.hsnCode ?? "—", mono: true },
    { label: "GST", value: `${product.gstRate}%` },
    { label: "MRP", value: mrp == null ? "—" : formatMoney(mrp) },
    { label: "Default cost", value: cost == null ? "—" : formatMoney(cost) },
    {
      label: "Tracking",
      value:
        [
          product.trackBatches ? "batches" : null,
          product.trackExpiry ? "expiry" : null,
        ]
          .filter(Boolean)
          .join(", ") || "none",
    },
    {
      label: "Min shelf life",
      value:
        product.minShelfLifeDays == null
          ? "—"
          : `${product.minShelfLifeDays} days`,
    },
  ];

  return (
    <div className="space-y-6 sm:space-y-7">
      <div>
        <Link href="/catalogue" className={backLinkClass}>
          ← Products
        </Link>
        <div className="mt-2">
          <PageHeader
            eyebrow={product.brandName || "Product"}
            title={variant.name}
            subtitle={`${variant.sku}${
              variant.name !== product.name ? ` · ${product.name}` : ""
            }`}
            actions={
              <Link
                href={`/catalogue/${variant.id}/edit`}
                className={buttonLinkClass}
              >
                Edit product
              </Link>
            }
          />
        </div>
      </div>

      <Panel>
        <PanelHeader
          title="Product details"
          description="Catalogue and tax facts used when posting stock."
        />
        <dl className="grid grid-cols-2 gap-x-4 gap-y-4 px-4 py-4 sm:grid-cols-3 sm:px-5 lg:grid-cols-5">
          {facts.map((fact) => (
            <div key={fact.label} className="min-w-0">
              <dt className="text-muted-foreground text-[10px] font-medium tracking-[0.08em] uppercase">
                {fact.label}
              </dt>
              <dd
                className={`mt-1 truncate text-[13px] ${fact.mono ? "font-mono tabular-nums" : ""}`}
              >
                {fact.value}
              </dd>
            </div>
          ))}
        </dl>
        {product.description ? (
          <p className="border-border text-muted-foreground border-t px-4 py-3 text-[12.5px] sm:px-5">
            {product.description}
          </p>
        ) : null}
      </Panel>

      <div className="grid gap-4 sm:grid-cols-2">
        <Panel>
          <PanelHeader title="Barcodes" />
          {variant.barcodes.length > 0 ? (
            <ul className="flex flex-wrap gap-1.5 px-4 py-4 sm:px-5">
              {variant.barcodes.map((barcode) => (
                <li
                  key={barcode}
                  className="bg-surface-muted rounded border px-2 py-1 font-mono text-[12px]"
                >
                  {barcode}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground px-4 py-4 text-[12.5px] sm:px-5">
              No barcodes recorded.
            </p>
          )}
        </Panel>

        <Panel>
          <PanelHeader title="Batches" />
          {variant.batches.length > 0 ? (
            <ul className="divide-border divide-y text-[12.5px]">
              {variant.batches.map((batch) => (
                <li
                  key={batch.id}
                  className="flex items-center justify-between gap-3 px-4 py-2.5 sm:px-5"
                >
                  <span className="font-mono">{batch.batchNo ?? "batch"}</span>
                  <span className="text-muted-foreground">
                    {batch.expiryDate
                      ? `Expires ${formatDate(batch.expiryDate)}`
                      : "No expiry"}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground px-4 py-4 text-[12.5px] sm:px-5">
              No batches recorded.
            </p>
          )}
        </Panel>
      </div>

      <Panel>
        <PanelHeader
          title="Movement history"
          description="Every stock movement for this product, newest first. Transfers show where the stock came from and went to."
        />
        <DataTable
          columns={movementColumns}
          rows={movements}
          getKey={(row) => row.id}
          caption="Movement history for this product"
          emptyTitle="No movements yet"
          emptyDescription="Opening stock, receipts and transfers will appear here."
        />
      </Panel>
    </div>
  );
}
