import Link from "next/link";
import { listCatalog } from "@/modules/catalog/server";
import { formatDate } from "@/lib/format";
import { buttonLinkClass, secondaryLinkClass } from "@/components/shared/form";

export default async function CataloguePage() {
  const items = await listCatalog();

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Products</h1>
          <p className="text-muted-foreground mt-1 text-sm">
            Every SKU is a product with its own barcode, batches and movement
            history.
          </p>
        </div>
        <div className="flex gap-2">
          <Link href="/catalogue/import" className={secondaryLinkClass}>
            Import
          </Link>
          <Link href="/catalogue/new" className={buttonLinkClass}>
            Add product
          </Link>
        </div>
      </div>

      <section className="bg-surface rounded-md border">
        <div className="border-border border-b px-4 py-3">
          <h2 className="text-sm font-semibold">All products</h2>
        </div>
        {items.length === 0 ? (
          <p className="text-muted-foreground px-4 py-6 text-sm">
            No products yet. Add the first one.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-muted-foreground border-border border-b text-left text-[11px] tracking-wide uppercase">
                  <th className="px-4 py-2 font-medium">SKU</th>
                  <th className="px-4 py-2 font-medium">Product</th>
                  <th className="px-4 py-2 font-medium">Shade / size</th>
                  <th className="px-4 py-2 font-medium">Barcodes</th>
                  <th className="px-4 py-2 font-medium">Batches</th>
                  <th className="px-4 py-2 font-medium">Tracking</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr
                    key={item.id}
                    className="border-border border-b last:border-0"
                  >
                    <td className="px-4 py-2.5 tabular-nums">{item.sku}</td>
                    <td className="px-4 py-2.5">
                      <Link
                        href={`/catalogue/${item.id}`}
                        className="font-medium hover:underline"
                      >
                        {item.name}
                      </Link>
                      {item.name !== item.productName ? (
                        <span className="text-muted-foreground">
                          {" "}
                          · {item.productName}
                        </span>
                      ) : null}
                    </td>
                    <td className="text-muted-foreground px-4 py-2.5">
                      {[item.shade, item.size].filter(Boolean).join(" · ") ||
                        "—"}
                    </td>
                    <td className="text-muted-foreground px-4 py-2.5 tabular-nums">
                      {item.barcodes.join(", ") || "—"}
                    </td>
                    <td className="px-4 py-2.5 tabular-nums">
                      {item.batches.length > 0
                        ? item.batches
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
                    </td>
                    <td className="text-muted-foreground px-4 py-2.5">
                      {[
                        item.trackBatches ? "batches" : null,
                        item.trackExpiry ? "expiry" : null,
                      ]
                        .filter(Boolean)
                        .join(", ") || "none"}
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
