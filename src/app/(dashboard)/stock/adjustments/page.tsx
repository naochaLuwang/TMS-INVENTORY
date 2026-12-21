import Link from "next/link";
import { redirect } from "next/navigation";
import { can, canAny, getViewer } from "@/lib/auth/viewer";
import { listAdjustments } from "@/modules/inventory/server";
import { backLinkClass, buttonLinkClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { Stat, StatGrid } from "@/components/ui/stat";
import { AdjustmentsWorkspace } from "./adjustments-workspace";

export default async function AdjustmentsPage() {
  const viewer = await getViewer();
  if (!canAny(viewer, ["inventory.adjust", "inventory.adjust.approve"])) {
    redirect("/dashboard");
  }

  const adjustments = await listAdjustments();
  const canCreate = can(viewer, "inventory.adjust");
  const canApprove = can(viewer, "inventory.adjust.approve");

  const pendingCount = adjustments.filter(
    (a) => a.status === "submitted",
  ).length;
  const postedCount = adjustments.filter((a) => a.status === "posted").length;
  const rejectedCount = adjustments.filter(
    (a) => a.status === "rejected",
  ).length;

  return (
    <div className="space-y-5">
      <div>
        <Link href="/stock" className={backLinkClass}>
          ← Stock
        </Link>
        <div className="mt-2">
          <PageHeader
            eyebrow="Inventory"
            title="Adjustments"
            subtitle="Corrections waiting for approval, and the history of those already decided."
            actions={
              canCreate ? (
                <Link href="/stock/adjustment" className={buttonLinkClass}>
                  New adjustment
                </Link>
              ) : null
            }
          />
        </div>
      </div>

      <StatGrid>
        <Stat label="Total documents" value={adjustments.length} />
        <Stat
          label="Pending approval"
          value={pendingCount}
          tone={pendingCount > 0 ? "warning" : "default"}
        />
        <Stat label="Posted" value={postedCount} />
        <Stat label="Rejected" value={rejectedCount} />
      </StatGrid>

      <Panel>
        <PanelHeader
          title="All adjustments"
          description="A submitted adjustment moves no stock until an approver at its location approves it."
        />
        <AdjustmentsWorkspace
          rows={adjustments}
          canCreate={canCreate}
          canApprove={canApprove}
        />
      </Panel>
    </div>
  );
}
