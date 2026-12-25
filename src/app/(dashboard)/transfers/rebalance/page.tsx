import Link from "next/link";
import { redirect } from "next/navigation";
import { can, canAny, getViewer } from "@/lib/auth/viewer";
import { listBranchStockMatrix } from "@/modules/transfers/server";
import { backLinkClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { RebalanceTable } from "./rebalance-table";

export default async function RebalancePage() {
  const viewer = await getViewer();
  if (!canAny(viewer, ["transfer.request", "inventory.transfer"])) {
    redirect("/transfers");
  }

  const { locations, rows } = await listBranchStockMatrix();
  const mode =
    can(viewer, "inventory.transfer") && viewer.locationCount >= 2
      ? "create"
      : "request";

  const imbalancedCount = rows.filter((r) => r.imbalanced).length;

  return (
    <div className="space-y-5">
      <div>
        <Link href="/transfers" className={backLinkClass}>
          ← Transfers
        </Link>
        <div className="mt-2">
          <PageHeader
            eyebrow="Transfers"
            title="Multi-branch rebalance"
            subtitle="Compare available sellable stock across branches and move surplus units in one click."
            meta={
              <span>
                {imbalancedCount} imbalanced SKU
                {imbalancedCount === 1 ? "" : "s"} · {rows.length} active total
              </span>
            }
          />
        </div>
      </div>

      <Panel>
        <PanelHeader
          title="Branch stock matrix"
          description="Green indicates surplus (4+ units); red indicates low or out of stock (0–1 units)."
        />
        <RebalanceTable locations={locations} rows={rows} mode={mode} />
      </Panel>
    </div>
  );
}
