import Link from "next/link";
import { requireCapability } from "@/lib/auth/viewer";
import { notFound } from "next/navigation";
import { getCatalogItem } from "@/modules/catalog/server";
import { formatDate } from "@/lib/format";
import { BatchPriceEditor } from "@/components/shared/batch-price-editor";
import { backLinkClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { ProductForm } from "../../product-form";
import { AddBarcodeForm, AddBatchForm } from "../../variant-extras";
import { CatalogStatusForm } from "../../catalog-status-form";
import { StatusBadge } from "@/components/ui/status-badge";

export default async function EditProductPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireCapability("catalog.write");
  const { id } = await params;
  const item = await getCatalogItem(id);
  if (!item) notFound();

  const { product, variant } = item;

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div>
        <Link href={`/catalogue/${variant.id}`} className={backLinkClass}>
          ← {product.name}
        </Link>
        <div className="mt-2">
          <PageHeader
            eyebrow={product.brandName || "Product"}
            title="Edit product"
            subtitle={variant.sku}
          />
        </div>
      </div>

      <Panel>
        <PanelHeader
          title="Product details"
          description="Name, SKU, shade, size, prices, tax and tracking."
        />
        <div className="px-4 py-4 sm:px-5">
          <ProductForm product={product} variant={variant} />
        </div>
      </Panel>

      <Panel>
        <PanelHeader
          title="Barcodes"
          description={`Current: ${variant.barcodes.join(", ") || "none"}`}
        />
        <div className="px-4 py-4 sm:px-5">
          <AddBarcodeForm variantId={variant.id} productId={product.id} />
        </div>
      </Panel>

      <Panel>
        <PanelHeader
          title="Batches"
          description={
            variant.batches.length > 0
              ? `${variant.batches.length} batch${variant.batches.length === 1 ? "" : "es"} recorded. Edit any batch selling price or add a new batch.`
              : "No batches recorded yet."
          }
        />
        {variant.batches.length > 0 ? (
          <ul className="divide-border border-border divide-y border-b">
            {variant.batches.map((batch) => (
              <li
                key={batch.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-5"
              >
                <div className="min-w-0">
                  <p className="font-mono text-[12.5px] font-medium">
                    {batch.batchNo ?? "Batch"}
                  </p>
                  <p className="text-muted-foreground text-[11.5px]">
                    {batch.expiryDate
                      ? `Expires ${formatDate(batch.expiryDate)}`
                      : "No expiry"}
                  </p>
                </div>
                <BatchPriceEditor
                  batchId={batch.id}
                  variantId={variant.id}
                  batchNo={batch.batchNo}
                  currentPrice={batch.sellingPrice}
                  fallbackPrice={
                    variant.sellingPrice ??
                    product.sellingPrice ??
                    variant.mrp ??
                    product.mrp ??
                    null
                  }
                />
              </li>
            ))}
          </ul>
        ) : null}
        <div className="px-4 py-4 sm:px-5">
          <AddBatchForm
            variantId={variant.id}
            productId={product.id}
            trackExpiry={product.trackExpiry}
          />
        </div>
      </Panel>

      <Panel>
        <PanelHeader
          title="Status"
          description="Archived products are hidden from the default catalogue view."
        />
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5">
          <div className="min-w-0">
            <p className="text-[13px] font-medium">Product</p>
            <p className="text-muted-foreground mt-0.5 text-[11.5px]">
              {product.status === "archived"
                ? "Archived. Restore it to show it in the active catalogue."
                : "Active. Archiving needs zero stock on hand and no open transfers."}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <StatusBadge status={product.status} />
            <CatalogStatusForm
              entity="product"
              id={product.id}
              variantId={variant.id}
              status={product.status}
            />
          </div>
        </div>
      </Panel>
    </div>
  );
}
