import Link from "next/link";
import { requireCapability } from "@/lib/auth/viewer";
import { backLinkClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { EmptyState } from "@/components/ui/empty-state";
import { getStockOptions } from "../options";
import { AdjustmentForm } from "../stock-forms";

export default async function AdjustStockPage() {
  await requireCapability("inventory.adjust");
  const { locations, catalog } = await getStockOptions();
  const blocked =
    locations.length === 0
      ? "Create a location before adjusting stock."
      : catalog.length === 0
        ? "Create a product before adjusting stock."
        : null;

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <Link href="/stock" className={backLinkClass}>
          ← Stock
        </Link>
        <div className="mt-2">
          <PageHeader
            title="New adjustment"
            subtitle="Record a signed correction with a reason. It stays unposted until an approver approves it."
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
            <AdjustmentForm locations={locations} catalog={catalog} />
          </div>
        )}
      </Panel>
    </div>
  );
}
