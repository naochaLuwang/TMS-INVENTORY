import Link from "next/link";
import { requireCapability } from "@/lib/auth/viewer";
import {
  listCatalogPresetDiscounts,
  type CatalogPresetDiscountRow,
} from "@/modules/catalog/server";
import { backLinkClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { PresetDiscountForm } from "./preset-discount-form";

function PresetRows({
  entity,
  rows,
  emptyText,
}: {
  entity: "brand" | "category";
  rows: CatalogPresetDiscountRow[];
  emptyText: string;
}) {
  if (rows.length === 0) {
    return (
      <p className="text-muted-foreground px-4 py-5 text-[12.5px] sm:px-5">
        {emptyText}
      </p>
    );
  }
  return (
    <ul className="divide-border border-border divide-y border-t">
      {rows.map((row) => (
        <li
          key={row.id}
          className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-5"
        >
          <div className="min-w-0">
            <p className="truncate text-[13px] font-medium">{row.name}</p>
            <p className="text-muted-foreground text-[11.5px]">
              {row.presetDiscountPercent === null
                ? "Not set"
                : row.presetDiscountPercent === 0
                  ? "0% (disabled)"
                  : `${row.presetDiscountPercent}% off selling price`}
            </p>
          </div>
          <PresetDiscountForm
            key={`${row.id}:${row.presetDiscountPercent ?? "x"}`}
            entity={entity}
            id={row.id}
            name={row.name}
            currentPercent={row.presetDiscountPercent}
          />
        </li>
      ))}
    </ul>
  );
}

export default async function PresetDiscountsPage() {
  await requireCapability("catalog.write");
  const { brands, categories } = await listCatalogPresetDiscounts();

  return (
    <div className="mx-auto max-w-4xl space-y-5">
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

      <Panel>
        <PanelHeader
          title="Brands"
          description="Applies to products of this brand unless the product, category or SKU sets its own value."
        />
        <PresetRows
          entity="brand"
          rows={brands}
          emptyText="No brands yet. Create a product with a brand first."
        />
      </Panel>

      <Panel>
        <PanelHeader
          title="Categories"
          description="Applies directly to products in this category. Parent-category values do not propagate."
        />
        <PresetRows
          entity="category"
          rows={categories}
          emptyText="No categories yet. Create a product with a category first."
        />
      </Panel>
    </div>
  );
}
