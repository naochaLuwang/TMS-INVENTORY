import Link from "next/link";
import { can, requireCapability } from "@/lib/auth/viewer";
import type { Viewer } from "@/lib/auth/viewer";
import { listRequisitions } from "@/modules/procurement/server";
import { transitionRequisitionAction } from "@/modules/procurement/actions";
import { formatDateTime } from "@/lib/format";
import {
  backLinkClass,
  buttonLinkClass,
  inputClass,
  secondaryButtonSmClass,
} from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { StatusBadge } from "@/components/ui/status-badge";
import { DataTable, type Column } from "@/components/ui/data-table";

type RequisitionRow = Awaited<ReturnType<typeof listRequisitions>>[number];

function columnsFor(viewer: Viewer): Column<RequisitionRow>[] {
  return [
    {
      key: "no",
      header: "No.",
      primary: true,
      cell: (row) => (
        <span className="font-mono text-[12.5px] font-medium">
          {row.requisitionNo}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      cell: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: "location",
      header: "Location",
      cell: (row) => row.locationName,
    },
    {
      key: "supplier",
      header: "Supplier",
      cell: (row) => (
        <span className="text-muted-foreground">{row.supplierName ?? "—"}</span>
      ),
    },
    {
      key: "lines",
      header: "Lines",
      align: "right",
      cell: (row) => row.lineCount,
    },
    {
      key: "requested",
      header: "Requested",
      cell: (row) => (
        <span className="text-muted-foreground">
          {formatDateTime(row.requestedAt)}
        </span>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      cell: (row) => {
        if (row.status !== "draft" && row.status !== "submitted") return null;
        const canWrite = can(viewer, "procurement.write");
        const canApprove = can(viewer, "procurement.approve");
        if (!canWrite && !canApprove) return null;
        return (
          <div className="flex flex-wrap items-center gap-1.5">
            {row.status === "draft" && canWrite ? (
              <form action={transitionRequisitionAction}>
                <input type="hidden" name="id" value={row.id} />
                <input type="hidden" name="action" value="submit" />
                <button type="submit" className={secondaryButtonSmClass}>
                  Submit
                </button>
              </form>
            ) : null}
            {row.status === "submitted" && canApprove ? (
              <>
                <form action={transitionRequisitionAction}>
                  <input type="hidden" name="id" value={row.id} />
                  <input type="hidden" name="action" value="approve" />
                  <button type="submit" className={secondaryButtonSmClass}>
                    Approve
                  </button>
                </form>
                <form
                  action={transitionRequisitionAction}
                  className="flex items-center gap-1"
                >
                  <input type="hidden" name="id" value={row.id} />
                  <input type="hidden" name="action" value="reject" />
                  <input
                    name="reason"
                    placeholder="Reason"
                    maxLength={300}
                    aria-label="Rejection reason"
                    className={`${inputClass} h-8 w-32`}
                  />
                  <button type="submit" className={secondaryButtonSmClass}>
                    Reject
                  </button>
                </form>
              </>
            ) : null}
          </div>
        );
      },
    },
  ];
}

export default async function RequisitionsPage() {
  const viewer = await requireCapability("procurement.read");
  const requisitions = await listRequisitions();

  return (
    <div className="space-y-5">
      <div>
        <Link href="/procurement" className={backLinkClass}>
          ← Procurement
        </Link>
        <div className="mt-2">
          <PageHeader
            eyebrow="Procurement"
            title="Requisitions"
            subtitle="Draft → submitted → approved or rejected, then converted to a purchase order."
            actions={
              can(viewer, "procurement.write") ? (
                <Link
                  href="/procurement/requisitions/new"
                  className={buttonLinkClass}
                >
                  New requisition
                </Link>
              ) : null
            }
          />
        </div>
      </div>

      <Panel>
        <PanelHeader
          title="All requisitions"
          description="Approval happens here; no stock moves until goods are received."
        />
        <DataTable
          columns={columnsFor(viewer)}
          rows={requisitions}
          getKey={(row) => row.id}
          caption="Purchase requisitions"
          emptyTitle="No requisitions yet"
          emptyDescription="Raise a requisition when a location needs stock purchased."
          emptyAction={
            can(viewer, "procurement.write") ? (
              <Link
                href="/procurement/requisitions/new"
                className={buttonLinkClass}
              >
                New requisition
              </Link>
            ) : undefined
          }
        />
      </Panel>
    </div>
  );
}
