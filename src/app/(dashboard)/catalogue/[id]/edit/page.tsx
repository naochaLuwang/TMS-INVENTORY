import Link from "next/link";
import { notFound } from "next/navigation";
import { getCatalogItem } from "@/modules/catalog/server";
import { formatDate } from "@/lib/format";
import { backLinkClass } from "@/components/shared/form";
import { ProductForm } from "../../product-form";
import { VariantForm } from "../../variant-form";
import { AddBarcodeForm, AddBatchForm } from "../../variant-extras";

export default async function EditProductPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const item = await getCatalogItem(id);
  if (!item) notFound();

  const { product, variant } = item;

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <Link href={`/catalogue/${variant.id}`} className={backLinkClass}>
          ← {variant.name}
        </Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">
          Edit product · {variant.sku}
        </h1>
      </div>

      <section className="bg-surface rounded-md border p-5">
        <h2 className="mb-4 text-sm font-semibold">Item details</h2>
        <VariantForm productId={product.id} variant={variant} />
      </section>

      <section className="bg-surface rounded-md border p-5">
        <h2 className="mb-4 text-sm font-semibold">Product details</h2>
        <ProductForm product={product} variantId={variant.id} />
      </section>

      <section className="bg-surface rounded-md border p-5">
        <h2 className="text-sm font-semibold">Barcodes</h2>
        <p className="text-muted-foreground mt-1 mb-4 text-sm">
          Current: {variant.barcodes.join(", ") || "none"}
        </p>
        <AddBarcodeForm variantId={variant.id} productId={product.id} />
      </section>

      <section className="bg-surface rounded-md border p-5">
        <h2 className="text-sm font-semibold">Batches</h2>
        <p className="text-muted-foreground mt-1 mb-4 text-sm">
          Current:{" "}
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
            : "none"}
        </p>
        <AddBatchForm
          variantId={variant.id}
          productId={product.id}
          trackExpiry={product.trackExpiry}
        />
      </section>
    </div>
  );
}
