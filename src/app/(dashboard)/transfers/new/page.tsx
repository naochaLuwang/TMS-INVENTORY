import Link from "next/link";
import { redirect } from "next/navigation";
import { can, getViewer } from "@/lib/auth/viewer";
import { backLinkClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { EmptyState } from "@/components/ui/empty-state";
import { getStockOptions } from "../../stock/options";
import { TransferForm } from "../transfer-form";

export default async function NewTransferPage() {
  const viewer = await getViewer();
  if (!can(viewer, "inventory.transfer") || viewer.locationCount < 2) {
    redirect("/transfers");
  }
  const { locations, catalog } = await getStockOptions();
  const blocked =
    locations.length < 2
      ? "You need access to at least two locations to transfer stock."
      : catalog.length === 0
        ? "Create a product before transferring stock."
        : null;

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div>
        <Link href="/transfers" className={backLinkClass}>
          ← Transfers
        </Link>
        <div className="mt-2">
          <PageHeader
            eyebrow="Transfers"
            title="New transfer"
            subtitle="Create a draft, reserve it, then dispatch and receive. Stock only moves on dispatch and receipt."
          />
        </div>
      </div>

      <Panel>
        <PanelHeader
          title="Transfer details"
          description="Pick the source and destination, then add the batches being sent."
        />
        {blocked ? (
          <EmptyState title="Not ready to transfer" description={blocked} />
        ) : (
          <div className="px-4 py-4 sm:px-5">
            <TransferForm locations={locations} catalog={catalog} />
          </div>
        )}
      </Panel>
    </div>
  );
}
