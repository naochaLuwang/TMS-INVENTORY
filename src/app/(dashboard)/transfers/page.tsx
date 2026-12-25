import Link from "next/link";
import { redirect } from "next/navigation";
import { can, canAny, getViewer } from "@/lib/auth/viewer";
import {
  listAwaitingApproval,
  listTransfers,
} from "@/modules/transfers/server";
import { PageHeader } from "@/components/ui/page-header";
import { Panel } from "@/components/ui/panel";
import { buttonLinkClass, secondaryLinkClass } from "@/components/shared/form";
import { TransfersList } from "./transfers-list";

const TERMINAL_STATUSES = new Set(["received", "closed", "cancelled"]);

export default async function TransfersPage() {
  const viewer = await getViewer();
  if (
    !canAny(viewer, [
      "inventory.transfer",
      "transfer.request",
      "transfer.approve",
    ])
  ) {
    redirect("/dashboard");
  }
  const canRequest = can(viewer, "transfer.request");
  const canCreate =
    can(viewer, "inventory.transfer") && viewer.locationCount >= 2;

  const [transfers, awaiting] = await Promise.all([
    listTransfers(),
    listAwaitingApproval(),
  ]);

  const awaitingIds = new Set(awaiting.map((row) => row.id));
  const approvalIds = transfers
    .filter((row) => awaitingIds.has(row.id))
    .map((row) => row.id);
  const openCount = transfers.filter(
    (row) => !TERMINAL_STATUSES.has(row.status),
  ).length;
  const meta =
    transfers.length > 0 ? (
      <span>
        {approvalIds.length > 0
          ? `${approvalIds.length} awaiting approval · `
          : ""}
        {openCount > 0 ? `${openCount} open` : "All complete"}
      </span>
    ) : undefined;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Transfers"
        meta={meta}
        actions={
          <>
            {canCreate || canRequest ? (
              <Link href="/transfers/rebalance" className={secondaryLinkClass}>
                Rebalance
              </Link>
            ) : null}
            {canCreate && canRequest ? (
              <Link href="/transfers/request" className={secondaryLinkClass}>
                Request stock
              </Link>
            ) : null}
            {canCreate ? (
              <Link href="/transfers/new" className={buttonLinkClass}>
                New transfer
              </Link>
            ) : canRequest ? (
              <Link href="/transfers/request" className={buttonLinkClass}>
                Request stock
              </Link>
            ) : null}
          </>
        }
      />

      <Panel>
        <TransfersList rows={transfers} approvalIds={approvalIds} />
      </Panel>
    </div>
  );
}
