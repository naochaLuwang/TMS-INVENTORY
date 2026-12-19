import Link from "next/link";
import { requireCapability } from "@/lib/auth/viewer";
import { notFound } from "next/navigation";
import { getCatalogItem } from "@/modules/catalog/server";
import { formatDate } from "@/lib/format";
import { backLinkClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { ProductForm } from "../../product-form";
import { VariantForm } from "../../variant-form";
import { AddBarcodeForm, AddBatchForm } from "../../variant-extras";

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
          ← {variant.name}
        </Link>
        <div className="mt-2">
          <PageHeader
            eyebrow={product.brandName || "Product"}
            title="Edit product"
            subtitle={`${variant.sku}${variant.name !== product.name ? ` · ${product.name}` : ""}`}
          />
        </div>
      </div>

      <Panel>
        <PanelHeader
          title="Item details"
          description="The sellable SKU: name, shade, size, prices and tracking."
        />
        <div className="px-4 py-4 sm:px-5">
          <VariantForm productId={product.id} variant={variant} />
        </div>
      </Panel>

      <Panel>
        <PanelHeader
          title="Product details"
          description="Shared by every SKU of this product."
        />
        <div className="px-4 py-4 sm:px-5">
          <ProductForm product={product} variantId={variant.id} />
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
          description={`Current: ${
            variant.batches.length > 0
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
              : "none"
          }`}
        />
        <div className="px-4 py-4 sm:px-5">
          <AddBatchForm
            variantId={variant.id}
            productId={product.id}
            trackExpiry={product.trackExpiry}
          />
        </div>
      </Panel>
    </div>
  );
}
