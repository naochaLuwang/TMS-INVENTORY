import Link from "next/link";
import { requireCapability } from "@/lib/auth/viewer";
import { backLinkClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { EmptyState } from "@/components/ui/empty-state";
import { getStockOptions } from "../options";
import { ReceiptForm } from "../stock-forms";

export default async function ReceiveStockPage() {
  await requireCapability("inventory.receive");
  const { locations, catalog } = await getStockOptions();
  const blocked =
    locations.length === 0
      ? "Create a location before receiving stock."
      : catalog.length === 0
        ? "Create a product before receiving stock."
        : null;

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <Link href="/stock" className={backLinkClass}>
          ← Stock
        </Link>
        <div className="mt-2">
          <PageHeader
            title="Receive stock"
            subtitle="Add stock received from a supplier or another source. Buy through purchase orders when the receipt needs a GRN and landed cost."
          />
        </div>
      </div>

      <Panel>
        <PanelHeader
          title="Direct receipt"
          description="The unit cost updates the moving weighted average for this batch and location."
        />
        {blocked ? (
          <EmptyState title="Not ready to receive" description={blocked} />
        ) : (
          <div className="px-4 py-4 sm:px-5">
            <ReceiptForm locations={locations} catalog={catalog} />
          </div>
        )}
      </Panel>
    </div>
  );
}
