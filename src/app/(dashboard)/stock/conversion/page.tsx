import Link from "next/link";
import { requireCapability } from "@/lib/auth/viewer";
import { listBalances } from "@/modules/inventory/server";
import { backLinkClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { EmptyState } from "@/components/ui/empty-state";
import { getStockOptions } from "../options";
import { MultiConversionForm } from "./multi-conversion-form";

export default async function ConvertStockPage() {
  await requireCapability("inventory.convert");
  const [{ locations, catalog }, balanceSnapshot] = await Promise.all([
    getStockOptions(),
    listBalances(),
  ]);

  const stockByLocVariant: Record<string, number> = {};
  for (const b of balanceSnapshot.rows) {
    if (b.classification !== "sellable") continue;
    const key = `${b.locationId}:${b.variantId}`;
    stockByLocVariant[key] = (stockByLocVariant[key] ?? 0) + b.onHand;
  }

  const blocked =
    locations.length === 0
      ? "Create a location before converting stock."
      : catalog.length === 0
        ? "Create a product before converting stock."
        : null;

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div>
        <Link href="/stock/conversions" className={backLinkClass}>
          ← Conversions
        </Link>
        <div className="mt-2">
          <PageHeader
            title="New conversion"
            subtitle="Convert sellable units into testers, gifts with purchase or samples. It stays unposted until an approver approves it."
          />
        </div>
      </div>

      <Panel>
        <PanelHeader
          title="Conversion"
          description="Total units and value are conserved: the source balance drops and the target balance rises by the same quantity. Stock moves only when an approver approves this document."
        />
        {blocked ? (
          <EmptyState title="Not ready to convert" description={blocked} />
        ) : (
          <div className="px-4 py-4 sm:px-5">
            <MultiConversionForm
              locations={locations}
              catalog={catalog}
              stockByLocVariant={stockByLocVariant}
            />
          </div>
        )}
      </Panel>
    </div>
  );
}
