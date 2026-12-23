import Link from "next/link";
import { requireCapability } from "@/lib/auth/viewer";
import { listCatalogPresetDiscounts } from "@/modules/catalog/server";
import { backLinkClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { PresetsWorkspace } from "./presets-workspace";

export default async function PresetDiscountsPage() {
  await requireCapability("catalog.write");
  const { brands, categories, products } = await listCatalogPresetDiscounts();

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div>
        <Link href="/catalogue" className={backLinkClass}>
          ← Catalogue
        </Link>
        <div className="mt-2">
          <PageHeader
            eyebrow="Catalogue"
            title="Preset discounts"
            subtitle="Automatic percentage off selling price at POS. Resolution: SKU → product → category → brand; 0 disables and blank inherits."
          />
        </div>
      </div>

      <PresetsWorkspace
        brands={brands}
        categories={categories}
        products={products}
      />
    </div>
  );
}
