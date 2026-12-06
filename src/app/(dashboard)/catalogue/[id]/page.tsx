import Link from "next/link";
import { notFound } from "next/navigation";
import { getCatalogItem } from "@/modules/catalog/server";
import { listMovementsForVariants } from "@/modules/inventory/server";
import {
  formatDate,
  formatDateTime,
  formatLabel,
  formatMoney,
} from "@/lib/format";
import { backLinkClass, buttonLinkClass } from "@/components/shared/form";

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
    { label: "SKU", value: variant.sku },
    {
      label: "Shade / size",
      value: [variant.shade, variant.size].filter(Boolean).join(" · ") || "—",
    },
    { label: "Brand", value: product.brandName || "—" },
    { label: "Category", value: product.categoryName || "—" },
    { label: "HSN", value: product.hsnCode ?? "—" },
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
    <div className="space-y-8">
      <div>
        <Link href="/catalogue" className={backLinkClass}>
          ← Products
        </Link>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">
              {variant.name}
            </h1>
            <p className="text-muted-foreground mt-1 text-sm">
              {variant.sku}
              {variant.name !== product.name ? ` · ${product.name}` : ""}
            </p>
          </div>
          <Link
            href={`/catalogue/${variant.id}/edit`}
            className={buttonLinkClass}
          >
            Edit product
          </Link>
        </div>
      </div>

      <section className="bg-surface rounded-md border p-5">
        <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-3 lg:grid-cols-5">
          {facts.map((fact) => (
            <div key={fact.label}>
              <dt className="text-muted-foreground text-[11px] tracking-wide uppercase">
                {fact.label}
              </dt>
              <dd className="mt-1 tabular-nums">{fact.value}</dd>
            </div>
          ))}
        </dl>
        {product.description ? (
          <p className="text-muted-foreground mt-4 text-sm">
            {product.description}
          </p>
        ) : null}
        <div className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
          <div>
            <p className="text-muted-foreground text-[11px] tracking-wide uppercase">
              Barcodes
            </p>
            <p className="mt-1 tabular-nums">
              {variant.barcodes.join(", ") || "—"}
            </p>
          </div>
          <div>
            <p className="text-muted-foreground text-[11px] tracking-wide uppercase">
              Batches
            </p>
            <p className="mt-1 tabular-nums">
              {variant.batches.length > 0
                ? variant.batches
                    .map(
                      (batch) =>
                        `${batch.batchNo ?? "batch"}${
                          batch.expiryDate
                            ? ` · ${formatDate(batch.expiryDate)}`
                            : ""
                        }`,
                    )
                    .join(", ")
                : "—"}
            </p>
          </div>
        </div>
      </section>

      <section className="bg-surface rounded-md border">
        <div className="border-border border-b px-4 py-3">
          <h2 className="text-sm font-semibold">Movement history</h2>
          <p className="text-muted-foreground mt-1 text-xs">
            Every stock movement for this product, newest first. Transfers show
            where the stock came from and went to.
          </p>
        </div>
        {movements.length === 0 ? (
          <p className="text-muted-foreground px-4 py-6 text-sm">
            No movements yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-muted-foreground border-border border-b text-left text-[11px] tracking-wide uppercase">
                  <th className="px-4 py-2 font-medium">Date and time</th>
                  <th className="px-4 py-2 font-medium">Type</th>
                  <th className="px-4 py-2 font-medium">From → To</th>
                  <th className="px-4 py-2 font-medium">Batch</th>
                  <th className="px-4 py-2 text-right font-medium">Qty</th>
                  <th className="px-4 py-2 font-medium">Reference / reason</th>
                </tr>
              </thead>
              <tbody>
                {movements.map((movement) => (
                  <tr
                    key={movement.id}
                    className="border-border border-b last:border-0"
                  >
                    <td className="text-muted-foreground px-4 py-2.5 whitespace-nowrap">
                      {formatDateTime(movement.createdAt)}
                    </td>
                    <td className="px-4 py-2.5 capitalize">
                      {formatLabel(movement.movementType)}
                    </td>
                    <td className="px-4 py-2.5">
                      {movement.sourceLocationName
                        ? `${movement.sourceLocationName} → ${movement.destinationLocationName}`
                        : movement.locationName}
                    </td>
                    <td className="px-4 py-2.5 tabular-nums">
                      {movement.batchNo ?? "—"}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums">
                      {movement.signedQty > 0 ? "+" : ""}
                      {movement.signedQty}
                    </td>
                    <td className="text-muted-foreground px-4 py-2.5">
                      {movement.referenceNo ?? movement.reason ?? "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
