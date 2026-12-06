import Link from "next/link";
import { CatalogItemForm } from "../catalog-item-form";
import { backLinkClass } from "@/components/shared/form";

export default function NewProductPage() {
  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <Link href="/catalogue" className={backLinkClass}>
          ← Products
        </Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">
          New product
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Add a product with its SKU, barcode and first batch.
        </p>
      </div>

      <section className="bg-surface rounded-md border p-5">
        <CatalogItemForm />
      </section>
    </div>
  );
}
