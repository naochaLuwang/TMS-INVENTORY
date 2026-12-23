import Link from "next/link";
import { requireCapability } from "@/lib/auth/viewer";
import { listCatalogCategories } from "@/modules/catalog/server";
import { backLinkClass, secondaryLinkClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { CategoriesWorkspace } from "./categories-workspace";

export default async function CategoriesPage() {
  await requireCapability("catalog.write");
  const categories = await listCatalogCategories();

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div>
        <Link href="/catalogue" className={backLinkClass}>
          ← Catalogue
        </Link>
        <div className="mt-2">
          <PageHeader
            eyebrow="Catalogue"
            title="Categories"
            subtitle="Organise parent/sub-categories, slugs, sort order and merge duplicates."
            actions={
              <Link href="/catalogue/presets" className={secondaryLinkClass}>
                Preset discounts
              </Link>
            }
          />
        </div>
      </div>

      <CategoriesWorkspace categories={categories} />
    </div>
  );
}
