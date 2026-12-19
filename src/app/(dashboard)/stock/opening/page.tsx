import Link from "next/link";
import { requireCapability } from "@/lib/auth/viewer";
import { backLinkClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { EmptyState } from "@/components/ui/empty-state";
import { getStockOptions } from "../options";
import { OpeningForm } from "../stock-forms";

export default async function OpeningStockPage() {
  await requireCapability("inventory.opening_balance");
  const { locations, catalog } = await getStockOptions();
  const blocked =
    locations.length === 0
      ? "Create a location before posting stock."
      : catalog.length === 0
        ? "Create a product before posting stock."
        : null;

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <Link href="/stock" className={backLinkClass}>
          ← Stock
        </Link>
        <div className="mt-2">
          <PageHeader
            title="Opening stock"
            subtitle="Record the first counted quantity for a SKU at a location. Posting writes one ledger group and is idempotent."
          />
        </div>
      </div>

      <Panel>
        <PanelHeader
          title="Opening balance"
          description="Use the counted quantity and the cost on the day of counting."
        />
        {blocked ? (
          <EmptyState title="Not ready to post" description={blocked} />
        ) : (
          <div className="px-4 py-4 sm:px-5">
            <OpeningForm locations={locations} catalog={catalog} />
          </div>
        )}
      </Panel>
    </div>
  );
}
