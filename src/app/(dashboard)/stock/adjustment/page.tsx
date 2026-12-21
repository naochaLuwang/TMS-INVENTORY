import Link from "next/link";
import { requireCapability } from "@/lib/auth/viewer";
import { listBalances } from "@/modules/inventory/server";
import { backLinkClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { EmptyState } from "@/components/ui/empty-state";
import { getStockOptions } from "../options";
import { MultiAdjustmentForm } from "./multi-adjustment-form";

export default async function AdjustStockPage() {
  await requireCapability("inventory.adjust");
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
      ? "Create a location before adjusting stock."
      : catalog.length === 0
        ? "Create a product before adjusting stock."
        : null;

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div>
        <Link href="/stock/adjustments" className={backLinkClass}>
          ← Adjustments
        </Link>
        <div className="mt-2">
          <PageHeader
            title="New adjustment"
            subtitle="Scan or search products to record a signed correction. It stays unposted until an approver approves it."
          />
        </div>
      </div>

      <Panel>
        <PanelHeader
          title="Adjustment"
          description="Negative quantities remove stock; positive quantities add it. Stock moves only when an approver approves this document."
        />
        {blocked ? (
          <EmptyState title="Not ready to adjust" description={blocked} />
        ) : (
          <div className="px-4 py-4 sm:px-5">
            <MultiAdjustmentForm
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
