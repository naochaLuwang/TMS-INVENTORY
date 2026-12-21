import Link from "next/link";
import { requireCapability } from "@/lib/auth/viewer";
import { listBalances } from "@/modules/inventory/server";
import { backLinkClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel } from "@/components/ui/panel";
import { EmptyState } from "@/components/ui/empty-state";
import { getStockOptions } from "../options";
import { BulkOpeningGrid } from "./bulk-opening-grid";

export default async function OpeningStockPage() {
  await requireCapability("inventory.opening_balance");
  const [{ locations, catalog }, balanceSnapshot] = await Promise.all([
    getStockOptions(),
    listBalances(),
  ]);

  const blocked =
    locations.length === 0
      ? "Create a location before posting stock."
      : catalog.length === 0
        ? "Create or sync products before posting opening stock."
        : null;

  const stockByLocVariant: Record<string, number> = {};
  for (const row of balanceSnapshot.rows) {
    if (row.classification !== "sellable") continue;
    const key = `${row.locationId}:${row.variantId}`;
    stockByLocVariant[key] = (stockByLocVariant[key] ?? 0) + row.onHand;
  }

  return (
    <div className="space-y-5">
      <div>
        <Link href="/stock" className={backLinkClass}>
          ← Stock
        </Link>
        <div className="mt-2">
          <PageHeader
            title="Opening stock"
            subtitle="Enter counted opening quantities across products at a location and post them in one batch."
          />
        </div>
      </div>

      {blocked ? (
        <Panel>
          <EmptyState title="Not ready to post" description={blocked} />
        </Panel>
      ) : (
        <BulkOpeningGrid
          locations={locations}
          catalog={catalog}
          stockByLocVariant={stockByLocVariant}
        />
      )}
    </div>
  );
}
